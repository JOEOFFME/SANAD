from collections import defaultdict
from datetime import datetime, timezone
from typing import Iterable

from sqlalchemy import func, text
from sqlalchemy.orm import Session, aliased

from app.config import settings
from app.models import Asset, SensorChannel, SensorReading, TopologyEdge
from app.twin.sensor_sim import DEFAULT_SENSOR_CHANNELS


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


def _windowed_recent_rows(
    db: Session,
    points_per_channel: int,
    *,
    asset_ids: list[int] | None = None,
) -> list[SensorReading]:
    source = db.query(
        SensorReading.id.label("reading_id"),
        func.row_number()
        .over(
            partition_by=(SensorReading.asset_id, SensorReading.sensor_type),
            order_by=SensorReading.timestamp.desc(),
        )
        .label("position"),
    )
    if asset_ids is not None:
        if not asset_ids:
            return []
        source = source.filter(SensorReading.asset_id.in_(asset_ids))
    ranked = source.subquery()
    reading = aliased(SensorReading)
    return (
        db.query(reading)
        .join(ranked, reading.id == ranked.c.reading_id)
        .filter(ranked.c.position <= points_per_channel)
        .order_by(reading.asset_id, reading.sensor_type, reading.timestamp)
        .all()
    )


def _recent_rows(
    db: Session,
    points_per_channel: int,
    *,
    legacy_asset_ids: list[int],
) -> list[SensorReading]:
    if db.bind is None or db.bind.dialect.name != "postgresql":
        return _windowed_recent_rows(db, points_per_channel)

    # Drive each short index scan from the configured channels. This keeps the
    # live query proportional to active sensors instead of total history size.
    configured = (
        db.query(SensorReading)
        .from_statement(
            text(
                """
                SELECT recent.id,
                       recent.asset_id,
                       recent.sensor_type,
                       recent.value,
                       recent.unit,
                       recent.timestamp
                FROM sensor_channels AS channel
                JOIN LATERAL (
                    SELECT reading.id,
                           reading.asset_id,
                           reading.sensor_type,
                           reading.value,
                           reading.unit,
                           reading.timestamp
                    FROM sensor_readings AS reading
                    WHERE reading.asset_id = channel.asset_id
                      AND reading.sensor_type = channel.sensor_key
                    ORDER BY reading.timestamp DESC
                    LIMIT :points_per_channel
                ) AS recent ON TRUE
                WHERE channel.enabled IS TRUE
                ORDER BY recent.asset_id,
                         recent.sensor_type,
                         recent.timestamp
                """
            )
        )
        .params(points_per_channel=points_per_channel)
        .all()
    )
    legacy = _windowed_recent_rows(
        db,
        points_per_channel,
        asset_ids=legacy_asset_ids,
    )
    return sorted(
        [*configured, *legacy],
        key=lambda row: (row.asset_id, row.sensor_type, row.timestamp),
    )


def build_live_payload(
    db: Session,
    *,
    include_history: bool = False,
    history_points: int | None = None,
) -> list[dict]:
    requested_points = history_points or settings.telemetry_history_points
    points = requested_points if include_history else min(requested_points, 10)
    asset_rows = db.query(Asset).all()
    all_channels = db.query(SensorChannel).all()
    configured_asset_ids = {channel.asset_id for channel in all_channels}
    rows = _recent_rows(
        db,
        points,
        legacy_asset_ids=[
            asset.id for asset in asset_rows if asset.id not in configured_asset_ids
        ],
    )
    if not rows:
        return []

    assets = {asset.id: asset for asset in asset_rows}
    configured = {
        (channel.asset_id, channel.sensor_key): channel
        for channel in all_channels
        if channel.enabled
    }
    grouped: dict[tuple[int, str], list[SensorReading]] = defaultdict(list)
    for row in rows:
        grouped[(row.asset_id, row.sensor_type)].append(row)

    latest_by_channel = {key: channel[-1] for key, channel in grouped.items()}
    anomalous_assets = set()
    for (asset_id, sensor_type), row in latest_by_channel.items():
        spec = _channel_spec(
            configured, configured_asset_ids, asset_id, sensor_type
        )
        if spec and not (spec["normal_min"] <= row.value <= spec["normal_max"]):
            anomalous_assets.add(asset_id)
    upstream_by_asset: dict[int, set[int]] = defaultdict(set)
    for edge in db.query(TopologyEdge).all():
        upstream_by_asset[edge.to_asset_id].add(edge.from_asset_id)

    now = datetime.now(timezone.utc)
    payload: list[dict] = []
    for (asset_id, sensor_type), channel in grouped.items():
        asset = assets.get(asset_id)
        spec = _channel_spec(
            configured, configured_asset_ids, asset_id, sensor_type
        )
        if asset is None or spec is None:
            continue
        low, high = spec["normal_min"], spec["normal_max"]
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
                    "sensor_label": spec["label"],
                    "sensor_category": spec["sensor_type"],
                    "normal_min": low,
                    "normal_max": high,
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


def _channel_spec(
    configured: dict[tuple[int, str], SensorChannel],
    configured_asset_ids: set[int],
    asset_id: int,
    sensor_type: str,
) -> dict | None:
    channel = configured.get((asset_id, sensor_type))
    if channel is not None:
        return {
            "sensor_type": channel.sensor_type,
            "label": channel.label,
            "unit": channel.unit,
            "normal_min": channel.normal_min,
            "normal_max": channel.normal_max,
        }
    if asset_id in configured_asset_ids:
        return None
    default = DEFAULT_SENSOR_CHANNELS.get(sensor_type)
    if default is None:
        return None
    return default
