import json
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.config import settings
from app.database import Base
from app.routers.system import operational_status
from app.services.ingestion import ingestion_health, record_ingestion_state
from data.mqtt import machine2_subscriber as subscriber


@pytest.fixture()
def session_factory(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    monkeypatch.setattr(subscriber, "SessionLocal", factory)
    monkeypatch.setattr(settings, "mqtt_subscriber_id", "test-subscriber")
    monkeypatch.setattr(settings, "mqtt_broker_host", "broker.test")
    monkeypatch.setattr(settings, "mqtt_topic", "sensors/#")
    try:
        yield factory
    finally:
        engine.dispose()


def _seed_asset(factory):
    with factory.begin() as db:
        asset = models.Asset(code="CRUSH_TEST", name="Crusher", asset_type="crusher")
        db.add(asset)
        db.flush()
        db.add(
            models.SensorChannel(
                asset_id=asset.id,
                sensor_key="vibration",
                sensor_type="vibration",
                label="Vibration",
                unit="mm/s",
                normal_min=2,
                normal_max=6,
                enabled=True,
                sort_order=0,
            )
        )
        return asset.id


def _payload(asset_id: int, timestamp: datetime, **overrides) -> bytes:
    body = {
        "asset_id": asset_id,
        "asset_code": "CRUSH_TEST",
        "sensor_type": "vibration",
        "value": 4.2,
        "unit": "mm/s",
        "timestamp": timestamp.isoformat(),
        **overrides,
    }
    return json.dumps(body).encode()


def test_subscriber_persists_once_and_tracks_duplicate(session_factory):
    asset_id = _seed_asset(session_factory)
    timestamp = datetime.now(timezone.utc)

    assert subscriber._store_message(
        f"sensors/{asset_id}", _payload(asset_id, timestamp)
    ) == "persisted"
    assert subscriber._store_message(
        f"sensors/{asset_id}", _payload(asset_id, timestamp)
    ) == "duplicate"

    with session_factory() as db:
        assert db.query(models.SensorReading).count() == 1
        source = db.query(models.IngestionSource).one()
        assert source.status == "connected"
        assert source.messages_received == 2
        assert source.messages_persisted == 1
        assert source.messages_rejected == 0


def test_subscriber_rejects_wrong_unit_and_topic_asset(session_factory):
    asset_id = _seed_asset(session_factory)
    timestamp = datetime.now(timezone.utc)

    assert subscriber._store_message(
        f"sensors/{asset_id}",
        _payload(asset_id, timestamp, unit="rpm"),
    ) == "rejected"
    assert subscriber._store_message(
        "sensors/999",
        _payload(asset_id, timestamp + timedelta(seconds=1)),
    ) == "rejected"

    with session_factory() as db:
        assert db.query(models.SensorReading).count() == 0
        source = db.query(models.IngestionSource).one()
        assert source.messages_received == 2
        assert source.messages_rejected == 2
        assert "topic asset" in source.last_error


def test_subscriber_rejects_future_and_non_finite_values(session_factory):
    asset_id = _seed_asset(session_factory)
    future = datetime.now(timezone.utc) + timedelta(
        seconds=settings.mqtt_future_tolerance_seconds + 1
    )

    assert subscriber._store_message(
        f"sensors/{asset_id}", _payload(asset_id, future)
    ) == "rejected"
    assert subscriber._store_message(
        f"sensors/{asset_id}",
        _payload(asset_id, datetime.now(timezone.utc), value=float("nan")),
    ) == "rejected"


def test_ingestion_health_detects_stale_heartbeat(session_factory):
    now = datetime.now(timezone.utc)
    with session_factory.begin() as db:
        source = record_ingestion_state(db, status="connected", connected_at=now)
        source.last_heartbeat_at = now - timedelta(minutes=2)

    with session_factory() as db:
        health = ingestion_health(db, now=now)

    assert health["state"] == "stale"
    assert health["heartbeat_age_seconds"] == 120


def test_operational_status_separates_subscriber_and_data_freshness(
    session_factory,
):
    asset_id = _seed_asset(session_factory)
    now = datetime.now(timezone.utc)
    with session_factory.begin() as db:
        db.add(
            models.SensorReading(
                asset_id=asset_id,
                sensor_type="vibration",
                value=4.4,
                unit="mm/s",
                timestamp=now,
            )
        )
        record_ingestion_state(
            db,
            status="connected",
            connected_at=now,
            last_message_at=now,
            last_event_at=now,
            last_persisted_at=now,
            received_delta=1,
            persisted_delta=1,
        )

    with session_factory() as db:
        status = operational_status(db)

    assert status.state == "operational"
    assert status.database.state == "ok"
    assert status.ingestion.state == "connected"
    assert status.telemetry.state == "fresh"
    assert status.asset_count == 1
    assert status.enabled_channel_count == 1
