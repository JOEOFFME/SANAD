from datetime import datetime, timedelta, timezone

from app.config import settings
from app.database import SessionLocal
from app.logging_config import setup_logging
from app.models import SensorReading


log = setup_logging("retention")


def purge_old_readings(
    *,
    retention_days: int | None = None,
    batch_size: int | None = None,
) -> int:
    days = retention_days or settings.telemetry_retention_days
    limit = batch_size or settings.retention_batch_size
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)
    total_deleted = 0

    while True:
        with SessionLocal.begin() as db:
            expired_ids = [
                reading_id
                for (reading_id,) in (
                    db.query(SensorReading.id)
                    .filter(SensorReading.timestamp < cutoff)
                    .order_by(SensorReading.timestamp, SensorReading.id)
                    .limit(limit)
                    .all()
                )
            ]
            if not expired_ids:
                break
            deleted = (
                db.query(SensorReading)
                .filter(SensorReading.id.in_(expired_ids))
                .delete(synchronize_session=False)
            )
            total_deleted += deleted
        log.info(
            "Retention batch deleted %s readings (total %s).",
            deleted,
            total_deleted,
        )

    log.info(
        "Retention completed: %s readings older than %s deleted.",
        total_deleted,
        cutoff.isoformat(),
    )
    return total_deleted


if __name__ == "__main__":
    purge_old_readings()
