from datetime import datetime, timezone
from time import perf_counter

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app import schemas
from app.database import get_db
from app.models import (
    AgentRun,
    Asset,
    AssetDocument,
    Incident,
    SensorChannel,
    SensorReading,
    User,
)
from app.config import settings
from app.services.ingestion import ingestion_health

router = APIRouter(tags=["system"])
API_STARTED_AT = datetime.now(timezone.utc)


@router.get("/health")
def health():
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "environment": settings.app_environment,
        "time": datetime.now(timezone.utc),
    }


@router.get("/ready")
def readiness(response: Response, db: Session = Depends(get_db)):
    checks: dict[str, str] = {}
    try:
        db.execute(text("SELECT 1"))
        checks["database"] = "ok"
    except Exception:
        checks["database"] = "error"

    asset_count = db.query(Asset).count() if checks["database"] == "ok" else 0
    latest = (
        db.query(SensorReading.timestamp)
        .order_by(SensorReading.timestamp.desc())
        .limit(1)
        .scalar()
        if checks["database"] == "ok"
        else None
    )
    checks["assets"] = "ok" if asset_count else "empty"
    if latest is None:
        checks["telemetry"] = "empty"
    else:
        latest_utc = latest if latest.tzinfo else latest.replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - latest_utc).total_seconds()
        checks["telemetry"] = (
            "ok" if age <= settings.sensor_silent_after_seconds else "stale"
        )
    if settings.auth_enabled:
        checks["auth"] = "ok" if db.query(User).filter(User.active.is_(True)).count() else "empty"
    else:
        checks["auth"] = "disabled"
    checks["subscriber"] = (
        ingestion_health(db)["state"] if checks["database"] == "ok" else "unknown"
    )
    ready = (
        checks["database"] == "ok"
        and asset_count > 0
        and checks["auth"] != "empty"
    )
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {
        "status": "ready" if ready else "not_ready",
        "checks": checks,
        "asset_count": asset_count,
        "last_reading_at": latest,
    }


@router.get("/system/status", response_model=schemas.PlatformStatus)
def operational_status(db: Session = Depends(get_db)):
    checked_at = datetime.now(timezone.utc)
    database_started = perf_counter()
    try:
        db.execute(text("SELECT 1"))
        database_state = "ok"
    except Exception:
        database_state = "error"
    database_latency_ms = round((perf_counter() - database_started) * 1_000, 2)

    if database_state == "error":
        return schemas.PlatformStatus(
            state="unavailable",
            checked_at=checked_at,
            api_started_at=API_STARTED_AT,
            uptime_seconds=max(0, int((checked_at - API_STARTED_AT).total_seconds())),
            database=schemas.PlatformDatabaseStatus(
                state="error", latency_ms=database_latency_ms
            ),
            ingestion=schemas.PlatformIngestionStatus(
                state="unknown",
                source_key=settings.mqtt_subscriber_id,
                status="unknown",
                broker=f"{settings.mqtt_broker_host}:{settings.mqtt_broker_port}",
                topic=settings.mqtt_topic,
                messages_received=0,
                messages_persisted=0,
                messages_rejected=0,
            ),
            telemetry=schemas.PlatformTelemetryStatus(
                state="empty",
                silent_after_seconds=settings.sensor_silent_after_seconds,
            ),
            agent=_agent_status(None),
            asset_count=0,
            enabled_channel_count=0,
            open_incident_count=0,
            ready_document_count=0,
        )

    asset_count = db.query(Asset).count()
    enabled_channel_count = (
        db.query(SensorChannel).filter(SensorChannel.enabled.is_(True)).count()
    )
    open_incident_count = (
        db.query(Incident).filter(Incident.resolved.is_(False)).count()
    )
    ready_document_count = (
        db.query(AssetDocument)
        .filter(AssetDocument.status == "ready")
        .count()
    )
    latest = (
        db.query(SensorReading.timestamp)
        .order_by(SensorReading.timestamp.desc())
        .limit(1)
        .scalar()
    )
    latest_utc = _as_utc(latest)
    telemetry_age = (
        max(0.0, round((checked_at - latest_utc).total_seconds(), 3))
        if latest_utc
        else None
    )
    telemetry_state = (
        "empty"
        if telemetry_age is None
        else "fresh"
        if telemetry_age <= settings.sensor_silent_after_seconds
        else "stale"
    )
    ingestion = ingestion_health(db, checked_at)
    last_run = db.query(AgentRun).order_by(AgentRun.created_at.desc()).first()
    platform_state = (
        "operational"
        if ingestion["state"] == "connected" and telemetry_state == "fresh"
        else "degraded"
    )

    return schemas.PlatformStatus(
        state=platform_state,
        checked_at=checked_at,
        api_started_at=API_STARTED_AT,
        uptime_seconds=max(0, int((checked_at - API_STARTED_AT).total_seconds())),
        database=schemas.PlatformDatabaseStatus(
            state="ok", latency_ms=database_latency_ms
        ),
        ingestion=schemas.PlatformIngestionStatus(
            **ingestion,
            broker=f"{settings.mqtt_broker_host}:{settings.mqtt_broker_port}",
            topic=settings.mqtt_topic,
        ),
        telemetry=schemas.PlatformTelemetryStatus(
            state=telemetry_state,
            last_reading_at=latest_utc,
            age_seconds=telemetry_age,
            silent_after_seconds=settings.sensor_silent_after_seconds,
        ),
        agent=_agent_status(last_run),
        asset_count=asset_count,
        enabled_channel_count=enabled_channel_count,
        open_incident_count=open_incident_count,
        ready_document_count=ready_document_count,
    )


def _agent_status(last_run: AgentRun | None) -> schemas.PlatformAgentStatus:
    if not settings.agent_enabled:
        state = "disabled"
    elif settings.groq_api_key:
        state = "active"
    else:
        state = "limited"
    return schemas.PlatformAgentStatus(
        state=state,
        supervisor_enabled=settings.agent_enabled,
        model_configured=bool(settings.groq_api_key),
        model_name=settings.groq_model if settings.groq_api_key else None,
        last_run_at=last_run.created_at if last_run else None,
        last_run_status=last_run.status if last_run else None,
    )


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
