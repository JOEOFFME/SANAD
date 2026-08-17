"""
Sensor simulation layer.
Single point of abstraction — swapping to real IoT later means
changing only generate_reading(), nothing else in the system.
"""
import random
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from app.models import Asset, SensorChannel, SensorReading

DEFAULT_SENSOR_CHANNELS = {
    "vibration": {
        "sensor_type": "vibration",
        "label": "Vibration",
        "unit": "mm/s",
        "normal_min": 2.0,
        "normal_max": 6.0,
    },
    "temperature": {
        "sensor_type": "temperature",
        "label": "Température",
        "unit": "C",
        "normal_min": 40.0,
        "normal_max": 75.0,
    },
    "throughput": {
        "sensor_type": "throughput",
        "label": "Débit",
        "unit": "t/h",
        "normal_min": 80.0,
        "normal_max": 150.0,
    },
}
NORMAL_RANGES = {
    key: (definition["normal_min"], definition["normal_max"])
    for key, definition in DEFAULT_SENSOR_CHANNELS.items()
}
SENSOR_UNITS = {
    key: definition["unit"] for key, definition in DEFAULT_SENSOR_CHANNELS.items()
}

def generate_reading(
    asset_type: str,
    sensor_type: str,
    anomaly: bool = False,
    normal_range: tuple[float, float] | None = None,
) -> float:
    """
    Core abstraction point. Real IoT integration later replaces
    ONLY this function's internals — callers never change.
    """
    low, high = normal_range or NORMAL_RANGES[sensor_type]
    if anomaly:
        spike = (high - low) * random.uniform(1.5, 3.0)
        return round(high + spike, 2)
    return round(random.uniform(low, high), 2)

def simulate_and_log(db: Session, asset_id: int, sensor_type: str, anomaly: bool = False) -> SensorReading:
    """Generates one reading and writes it to the DB."""
    asset = db.get(Asset, asset_id)
    if asset is None:
        raise ValueError(f"Asset id={asset_id} not found — cannot simulate reading")
    spec = resolve_sensor_spec(db, asset_id, sensor_type)
    normal_range = (spec["normal_min"], spec["normal_max"])
    value = generate_reading(asset.asset_type, sensor_type, anomaly, normal_range)
    reading = SensorReading(
        asset_id=asset_id,
        sensor_type=sensor_type,
        value=value,
        unit=spec["unit"],
        timestamp=datetime.now(timezone.utc),
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)
    return reading

def simulate_all_assets(db: Session, sensor_types: list = None):
    """Generates one reading per asset per sensor type — for a quick full-line snapshot."""
    assets = db.query(Asset).all()
    results = []
    for asset in assets:
        active_types = sensor_types or [
            spec["sensor_key"] for spec in configured_sensor_specs(db, asset.id)
        ]
        for stype in active_types:
            reading = simulate_and_log(db, asset.id, stype)
            results.append(reading)
    return results


def configured_sensor_specs(db: Session, asset_id: int) -> list[dict]:
    channels = (
        db.query(SensorChannel)
        .filter(SensorChannel.asset_id == asset_id)
        .order_by(SensorChannel.sort_order, SensorChannel.id)
        .all()
    )
    if channels:
        return [
            {
                "sensor_key": channel.sensor_key,
                "sensor_type": channel.sensor_type,
                "label": channel.label,
                "unit": channel.unit,
                "normal_min": channel.normal_min,
                "normal_max": channel.normal_max,
            }
            for channel in channels
            if channel.enabled
        ]
    return [
        {"sensor_key": key, **definition}
        for key, definition in DEFAULT_SENSOR_CHANNELS.items()
    ]


def resolve_sensor_spec(db: Session, asset_id: int, sensor_key: str) -> dict:
    specs = configured_sensor_specs(db, asset_id)
    for spec in specs:
        if spec["sensor_key"] == sensor_key:
            return spec
    raise KeyError(sensor_key)
