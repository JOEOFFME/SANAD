from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.database import Base
from data.maintenance import purge_old_readings as retention


def test_retention_deletes_expired_rows_in_batches(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    monkeypatch.setattr(retention, "SessionLocal", factory)
    now = datetime.now(timezone.utc)

    with factory.begin() as db:
        asset = models.Asset(code="RET", name="Retention", asset_type="screen")
        db.add(asset)
        db.flush()
        db.add_all(
            [
                models.SensorReading(
                    asset_id=asset.id,
                    sensor_type="vibration",
                    value=float(index),
                    unit="mm/s",
                    timestamp=now - timedelta(days=60, seconds=index),
                )
                for index in range(5)
            ]
            + [
                models.SensorReading(
                    asset_id=asset.id,
                    sensor_type="vibration",
                    value=9,
                    unit="mm/s",
                    timestamp=now,
                )
            ]
        )

    assert retention.purge_old_readings(retention_days=30, batch_size=2) == 5
    with factory() as db:
        remaining = db.query(models.SensorReading).all()
        assert len(remaining) == 1
        assert remaining[0].value == 9

    engine.dispose()
