from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.drift import build_drift_overview
from app.services.telemetry import build_live_payload

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/drift", response_model=schemas.DriftOverview)
def predictive_drift(
    forecast_hours: int = Query(default=24, ge=1, le=720),
    asset_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
):
    if asset_id is not None and db.get(models.Asset, asset_id) is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    return build_drift_overview(
        db,
        forecast_hours=forecast_hours,
        asset_ids=[asset_id] if asset_id is not None else None,
    )


@router.get("/overview", response_model=schemas.OperationsOverview)
def operations_overview(
    hours: int = Query(default=24, ge=1, le=24 * 90),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    live = build_live_payload(db)
    assets = db.query(models.Asset).order_by(models.Asset.id).all()
    configured_asset_ids = {
        asset_id
        for (asset_id,) in db.query(models.SensorChannel.asset_id).distinct().all()
    }
    configured_counts = dict(
        db.query(
            models.SensorChannel.asset_id,
            func.count(models.SensorChannel.id),
        )
        .filter(models.SensorChannel.enabled.is_(True))
        .group_by(models.SensorChannel.asset_id)
        .all()
    )
    by_asset: dict[int, list[dict]] = {}
    for reading in live:
        by_asset.setdefault(reading["asset_id"], []).append(reading)

    states: list[schemas.AssetOperationalState] = []
    for asset in assets:
        channels = by_asset.get(asset.id, [])
        alarms = [reading for reading in channels if reading["anomaly"]]
        silent = [reading for reading in channels if reading["silent"]]
        configured_count = configured_counts.get(
            asset.id,
            0 if asset.id in configured_asset_ids else 3,
        )
        missing_count = max(0, configured_count - len(channels))
        if not channels:
            state = "no_data"
        elif len(silent) + missing_count == configured_count:
            state = "offline"
        elif alarms:
            state = "critical"
        elif silent or missing_count or any(reading["cascade_risk"] for reading in channels):
            state = "warning"
        else:
            state = "nominal"
        throughput = next(
            (
                reading["value"]
                for reading in channels
                if reading["sensor_type"] == "throughput" and not reading["silent"]
            ),
            None,
        )
        states.append(
            schemas.AssetOperationalState(
                asset_id=asset.id,
                code=asset.code,
                name=asset.name,
                state=state,
                active_channels=len(channels) - len(silent),
                alarm_channels=len(alarms),
                silent_channels=len(silent) + missing_count,
                throughput=throughput,
            )
        )

    readings_in_window = (
        db.query(func.count(models.SensorReading.id))
        .filter(models.SensorReading.timestamp >= now - timedelta(hours=hours))
        .scalar()
        or 0
    )
    open_incidents = (
        db.query(func.count(models.Incident.id))
        .filter(models.Incident.resolved.is_(False))
        .scalar()
        or 0
    )
    unacknowledged = (
        db.query(func.count(models.Incident.id))
        .filter(
            models.Incident.resolved.is_(False),
            models.Incident.acknowledged.is_(False),
        )
        .scalar()
        or 0
    )
    throughput_values = [
        state.throughput for state in states if state.throughput is not None
    ]
    return schemas.OperationsOverview(
        generated_at=now,
        window_hours=hours,
        asset_count=len(assets),
        nominal_assets=sum(state.state == "nominal" for state in states),
        warning_assets=sum(state.state in {"warning", "no_data"} for state in states),
        critical_assets=sum(state.state == "critical" for state in states),
        offline_assets=sum(state.state == "offline" for state in states),
        configured_channels=sum(
            state.active_channels + state.silent_channels for state in states
        ),
        active_channels=sum(state.active_channels for state in states),
        alarm_channels=sum(state.alarm_channels for state in states),
        readings_in_window=readings_in_window,
        open_incidents=open_incidents,
        unacknowledged_incidents=unacknowledged,
        average_throughput=(
            round(sum(throughput_values) / len(throughput_values), 2)
            if throughput_values
            else None
        ),
        assets=states,
    )
