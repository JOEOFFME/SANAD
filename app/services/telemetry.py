from collections import defaultdict
from datetime import datetime, timezone
from typing import Iterable

from sqlalchemy import func
from sqlalchemy.orm import Session, aliased

from app.config import settings
from app.models import Asset, SensorReading, TopologyEdge
from app.twin.sensor_sim import NORMAL_RANGES


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _trend(values: list[float]) -> str:
    if len(values) < 6:
        return "stable"
    midpoint = len(values) // 2
    early = sum(values[:midpoint]) / midpoint
    late = sum(values[midpoint:]) / (len(values) - midpoint)
    spread = max(values) - min(values)
    threshold = max(spread * 0.15, 0.01)
    if late - early > threshold:
        return "rising"
    if late - early < -threshold:
        return "falling"
    return "stable"


def _recent_rows(db: Session, points_per_channel: int) -> list[SensorReading]:
    ranked = (
        db.query(
            SensorReading.id.label("reading_id"),
            func.row_number()
            .over(
                partition_by=(SensorReading.asset_id, SensorReading.sensor_type),
                order_by=SensorReading.timestamp.desc(),
            )
            .label("position"),
        )
        .subquery()
    )
    reading = aliased(SensorReading)
    return (
        db.query(reading)
        .join(ranked, reading.id == ranked.c.reading_id)
        .filter(ranked.c.position <= points_per_channel)
        .order_by(reading.asset_id, reading.sensor_type, reading.timestamp)
        .all()
    )


def build_live_payload(
    db: Session,
    *,
    include_history: bool = False,
    history_points: int | None = None,
) -> list[dict]:
    points = history_points or settings.telemetry_history_points
    rows = _recent_rows(db, points)
    if not rows:
        return []

    assets = {asset.id: asset for asset in db.query(Asset).all()}
    grouped: dict[tuple[int, str], list[SensorReading]] = defaultdict(list)
    for row in rows:
        grouped[(row.asset_id, row.sensor_type)].append(row)

    latest_by_channel = {key: channel[-1] for key, channel in grouped.items()}
    anomalous_assets = {
        asset_id
        for (asset_id, sensor_type), row in latest_by_channel.items()
        if sensor_type in NORMAL_RANGES
        and not (NORMAL_RANGES[sensor_type][0] <= row.value <= NORMAL_RANGES[sensor_type][1])
    }
    upstream_by_asset: dict[int, set[int]] = defaultdict(set)
    for edge in db.query(TopologyEdge).all():
        upstream_by_asset[edge.to_asset_id].add(edge.from_asset_id)

    now = datetime.now(timezone.utc)
    payload: list[dict] = []
    for (asset_id, sensor_type), channel in grouped.items():
        asset = assets.get(asset_id)
        if asset is None or sensor_type not in NORMAL_RANGES:
            continue
        low, high = NORMAL_RANGES[sensor_type]
        latest = channel[-1]
        trend = _trend([row.value for row in channel[-10:]])
        cascade_risk = bool(upstream_by_asset[asset_id] & anomalous_assets)
        selected: Iterable[SensorReading] = channel if include_history else [latest]
        for row in selected:
            age = (now - _as_utc(latest.timestamp)).total_seconds()
            payload.append(
                {
                    "asset_id": asset.id,
                    "asset_code": asset.code,
                    "asset_name": asset.name,
                    "asset_type": asset.asset_type,
                    "sensor_type": sensor_type,
                    "value": row.value,
                    "unit": row.unit,
                    "timestamp": _as_utc(row.timestamp).isoformat(),
                    "anomaly": not (low <= row.value <= high),
                    "trend": trend,
                    "cascade_risk": cascade_risk,
                    "silent": age > settings.sensor_silent_after_seconds,
                }
            )
    return payload

