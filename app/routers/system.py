from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models import Asset, SensorReading, User
from app.config import settings

router = APIRouter(tags=["system"])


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
