from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.database import get_db
from app import models, schemas
from app.twin.sensor_sim import simulate_and_log, simulate_all_assets
from app.twin.sensor_sim import NORMAL_RANGES
from app.twin.anomaly import check_latest_reading
from app.services.telemetry import build_live_payload

router = APIRouter(prefix="/sensors", tags=["sensors"])

@router.post("/{asset_id}/simulate")
def simulate_reading(asset_id: int, sensor_type: str, anomaly: bool = False, db: Session = Depends(get_db)):
    try:
        reading = simulate_and_log(db, asset_id, sensor_type, anomaly)
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"asset_id": reading.asset_id, "sensor_type": reading.sensor_type, "value": reading.value, "unit": reading.unit}

@router.post("/simulate-all")
def simulate_all(db: Session = Depends(get_db)):
    readings = simulate_all_assets(db)
    return {"count": len(readings)}

@router.get("/{asset_id}/check")
def check_asset(asset_id: int, sensor_type: str, db: Session = Depends(get_db)):
    try:
        return check_latest_reading(db, asset_id, sensor_type)
    except KeyError as exc:
        raise HTTPException(status_code=400, detail="Unknown sensor type.") from exc

@router.get("/scan")
def scan(db: Session = Depends(get_db)):
    findings = []
    for item in build_live_payload(db):
        if not item["anomaly"]:
            continue
        low, high = NORMAL_RANGES[item["sensor_type"]]
        deviation = (
            (item["value"] - high) / (high - low)
            if item["value"] > high
            else (low - item["value"]) / (high - low)
        )
        findings.append(
            {
                **item,
                "status": "anomaly",
                "severity": (
                    "low"
                    if deviation < 0.5
                    else "medium"
                    if deviation < 1.5
                    else "high"
                ),
                "deviation_ratio": round(deviation, 2),
            }
        )
    return findings


@router.get("/{asset_id}/readings", response_model=schemas.ReadingsPage)
def list_readings(
    asset_id: int,
    sensor_type: str | None = None,
    limit: int = Query(default=300, ge=1, le=5000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    if db.get(models.Asset, asset_id) is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    query = db.query(models.SensorReading).filter(
        models.SensorReading.asset_id == asset_id
    )
    if sensor_type:
        query = query.filter(models.SensorReading.sensor_type == sensor_type)
    total = query.with_entities(func.count(models.SensorReading.id)).scalar() or 0
    items = (
        query.order_by(models.SensorReading.timestamp.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items.reverse()
    return schemas.ReadingsPage(items=items, total=total, limit=limit, offset=offset)
