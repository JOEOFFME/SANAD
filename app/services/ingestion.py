from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app import models
from app.config import settings


def record_ingestion_state(
    db: Session,
    *,
    status: str | None = None,
    connected_at: datetime | None = None,
    last_message_at: datetime | None = None,
    last_event_at: datetime | None = None,
    last_persisted_at: datetime | None = None,
    received_delta: int = 0,
    persisted_delta: int = 0,
    rejected_delta: int = 0,
    last_error: str | None = None,
    clear_error: bool = False,
) -> models.IngestionSource:
    now = datetime.now(timezone.utc)
    source = (
        db.query(models.IngestionSource)
        .filter(models.IngestionSource.source_key == settings.mqtt_subscriber_id)
        .one_or_none()
    )
    if source is None:
        source = models.IngestionSource(
            source_key=settings.mqtt_subscriber_id,
            protocol="mqtt",
            status=status or "starting",
            broker_host=settings.mqtt_broker_host,
            topic=settings.mqtt_topic,
            messages_received=0,
            messages_persisted=0,
            messages_rejected=0,
        )
        db.add(source)

    source.last_heartbeat_at = now
    source.updated_at = now
    source.broker_host = settings.mqtt_broker_host
    source.topic = settings.mqtt_topic
    if status is not None:
        source.status = status
    if connected_at is not None:
        source.connected_at = connected_at
    if last_message_at is not None:
        source.last_message_at = last_message_at
    if last_event_at is not None:
        source.last_event_at = last_event_at
    if last_persisted_at is not None:
        source.last_persisted_at = last_persisted_at
    source.messages_received = (source.messages_received or 0) + received_delta
    source.messages_persisted = (source.messages_persisted or 0) + persisted_delta
    source.messages_rejected = (source.messages_rejected or 0) + rejected_delta
    if clear_error:
        source.last_error = None
    elif last_error is not None:
        source.last_error = last_error[:2_000]
    return source


def ingestion_health(db: Session, now: datetime | None = None) -> dict:
    checked_at = now or datetime.now(timezone.utc)
    source = (
        db.query(models.IngestionSource)
        .filter(models.IngestionSource.source_key == settings.mqtt_subscriber_id)
        .one_or_none()
    )
    if source is None:
        return {
            "state": "unknown",
            "source_key": settings.mqtt_subscriber_id,
            "status": "unknown",
            "heartbeat_age_seconds": None,
            "last_heartbeat_at": None,
            "last_message_at": None,
            "last_event_at": None,
            "last_persisted_at": None,
            "messages_received": 0,
            "messages_persisted": 0,
            "messages_rejected": 0,
            "last_error": None,
        }

    heartbeat_age = _age_seconds(source.last_heartbeat_at, checked_at)
    heartbeat_timeout = max(settings.mqtt_heartbeat_interval_seconds * 3, 15)
    if heartbeat_age is None or heartbeat_age > heartbeat_timeout:
        state = "stale"
    elif source.status == "connected":
        state = "connected"
    elif source.status in {"starting", "connecting"}:
        state = "connecting"
    else:
        state = "disconnected"

    return {
        "state": state,
        "source_key": source.source_key,
        "status": source.status,
        "heartbeat_age_seconds": heartbeat_age,
        "last_heartbeat_at": source.last_heartbeat_at,
        "last_message_at": source.last_message_at,
        "last_event_at": source.last_event_at,
        "last_persisted_at": source.last_persisted_at,
        "messages_received": source.messages_received,
        "messages_persisted": source.messages_persisted,
        "messages_rejected": source.messages_rejected,
        "last_error": source.last_error,
    }


def _age_seconds(value: datetime | None, now: datetime) -> float | None:
    if value is None:
        return None
    aware = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return max(0.0, round((now - aware).total_seconds(), 3))
