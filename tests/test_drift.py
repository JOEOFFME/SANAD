from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models, schemas
from app.database import Base
from app.services.drift import analyze_drift_series, build_drift_overview


NOW = datetime(2026, 8, 11, 12, 0, tzinfo=timezone.utc)


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def series(values: list[float], *, age_seconds: int = 0):
    end = NOW - timedelta(seconds=age_seconds)
    start = end - timedelta(minutes=len(values) - 1)
    timestamps = [start + timedelta(minutes=index) for index in range(len(values))]
    return values, timestamps


def test_predictive_drift_estimates_threshold_crossing():
    values, timestamps = series([50 + index * 2 for index in range(24)])

    result = analyze_drift_series(
        values,
        timestamps,
        normal_min=0,
        normal_max=100,
        forecast_hours=2,
        now=NOW,
        stale_after_seconds=30,
    )

    assert result["state"] == "predicted"
    assert result["direction"] == "rising"
    assert result["threshold_value"] == 100
    assert 0 < result["eta_hours"] < 1
    assert result["confidence"] >= 0.8
    assert result["estimated_threshold_at"] > timestamps[-1]


def test_predictive_drift_rejects_stale_and_insufficient_series():
    values, timestamps = series(
        [50 + index * 2 for index in range(24)], age_seconds=120
    )
    stale = analyze_drift_series(
        values,
        timestamps,
        normal_min=0,
        normal_max=100,
        now=NOW,
        stale_after_seconds=30,
    )
    insufficient = analyze_drift_series(
        *series([40, 41, 42, 43]),
        normal_min=0,
        normal_max=100,
        now=NOW,
    )

    assert stale["state"] == "stale"
    assert stale["estimated_threshold_at"] is None
    assert insufficient["state"] == "insufficient"
    assert insufficient["confidence"] == 0


def test_predictive_drift_distinguishes_stable_and_breached_series():
    stable_values = [50 + (0.15 if index % 2 else -0.15) for index in range(24)]
    stable = analyze_drift_series(
        *series(stable_values),
        normal_min=0,
        normal_max=100,
        now=NOW,
        stale_after_seconds=30,
    )
    breached_values = [70 + index * 1.5 for index in range(22)]
    breached = analyze_drift_series(
        *series(breached_values),
        normal_min=0,
        normal_max=100,
        now=NOW,
        stale_after_seconds=30,
    )

    assert stable["state"] == "stable"
    assert stable["direction"] == "stable"
    assert breached["state"] == "breached"
    assert breached["severity"] == "critical"
    assert breached["eta_hours"] == 0


def test_drift_overview_uses_configured_channels_and_validates_contract(db):
    asset = models.Asset(code="DRIFT_01", name="Convoyeur", asset_type="conveyor")
    db.add(asset)
    db.flush()
    db.add(
        models.SensorChannel(
            asset_id=asset.id,
            sensor_key="belt_temperature",
            sensor_type="temperature",
            label="Température bande",
            unit="C",
            normal_min=20,
            normal_max=80,
            enabled=True,
            sort_order=0,
        )
    )
    values, timestamps = series([35 + index * 1.8 for index in range(24)])
    db.add_all(
        [
            models.SensorReading(
                asset_id=asset.id,
                sensor_type="belt_temperature",
                value=value,
                unit="C",
                timestamp=timestamp,
            )
            for value, timestamp in zip(values, timestamps)
        ]
    )
    db.commit()

    overview = build_drift_overview(
        db,
        forecast_hours=2,
        asset_ids=[asset.id],
        now=NOW,
    )
    validated = schemas.DriftOverview.model_validate(overview)

    assert validated.asset_count == 1
    assert validated.channel_count == 1
    assert validated.predicted_count == 1
    assert validated.analyses[0].sensor_key == "belt_temperature"
