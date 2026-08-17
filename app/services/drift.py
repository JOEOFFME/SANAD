from __future__ import annotations

from datetime import datetime, timedelta, timezone
from math import sqrt
from statistics import fmean, median

from sqlalchemy.orm import Session

from app import models
from app.config import settings


STATE_RANK = {
    "breached": 0,
    "predicted": 1,
    "watching": 2,
    "stale": 3,
    "insufficient": 4,
    "stable": 5,
}


def analyze_drift_series(
    values: list[float],
    timestamps: list[datetime],
    *,
    normal_min: float,
    normal_max: float,
    forecast_hours: int | None = None,
    now: datetime | None = None,
    min_points: int | None = None,
    min_observation_seconds: int | None = None,
    stale_after_seconds: int | None = None,
) -> dict:
    if len(values) != len(timestamps):
        raise ValueError("values and timestamps must have identical lengths")
    if normal_max <= normal_min:
        raise ValueError("normal_max must be greater than normal_min")

    current_time = _as_utc(now or datetime.now(timezone.utc))
    horizon = forecast_hours or settings.drift_forecast_hours
    required_points = min_points or settings.drift_min_points
    required_seconds = (
        min_observation_seconds or settings.drift_min_observation_seconds
    )
    stale_seconds = stale_after_seconds or settings.sensor_silent_after_seconds
    ordered = sorted(
        zip((_as_utc(item) for item in timestamps), values),
        key=lambda item: item[0],
    )
    point_count = len(ordered)
    base = {
        "state": "insufficient",
        "severity": "none",
        "direction": "stable",
        "point_count": point_count,
        "latest_value": round(float(ordered[-1][1]), 4) if ordered else None,
        "normal_min": normal_min,
        "normal_max": normal_max,
        "observed_from": ordered[0][0] if ordered else None,
        "observed_to": ordered[-1][0] if ordered else None,
        "observed_hours": (
            round((ordered[-1][0] - ordered[0][0]).total_seconds() / 3600, 4)
            if len(ordered) > 1
            else 0.0
        ),
        "slope_per_hour": None,
        "normalized_slope_per_hour": None,
        "projected_value": None,
        "projected_at": None,
        "threshold_value": None,
        "estimated_threshold_at": None,
        "eta_hours": None,
        "confidence": 0.0,
        "reason": "Historique insuffisant pour calculer une dérive fiable.",
    }
    if not ordered or point_count < required_points:
        return base

    latest_at = ordered[-1][0]
    if (current_time - latest_at).total_seconds() > stale_seconds:
        return {
            **base,
            "state": "stale",
            "reason": "Dernière mesure trop ancienne; aucune projection n'est publiée.",
        }

    observed_seconds = (latest_at - ordered[0][0]).total_seconds()
    if observed_seconds < required_seconds:
        return {
            **base,
            "reason": (
                "Fenêtre d'observation trop courte pour distinguer une dérive "
                "d'une variation instantanée."
            ),
        }

    sample = _even_sample(ordered, maximum=80)
    origin = sample[0][0]
    x_values = [
        (timestamp - origin).total_seconds() / 3600 for timestamp, _ in sample
    ]
    y_values = [float(value) for _, value in sample]
    slope = _theil_sen_slope(x_values, y_values)
    correlation = abs(_correlation(x_values, y_values))
    span = normal_max - normal_min
    observed_hours = observed_seconds / 3600
    normalized_slope = slope / span
    effect_ratio = abs(slope * observed_hours) / span
    direction = "rising" if slope > 0 else "falling" if slope < 0 else "stable"
    consistency = _direction_consistency(y_values, direction, span)
    coverage = min(1.0, point_count / max(required_points * 2.0, 1.0))
    effect_score = min(1.0, effect_ratio / 0.12)
    confidence = _clamp(
        0.45 * correlation
        + 0.20 * consistency
        + 0.20 * coverage
        + 0.15 * effect_score
    )

    recent_width = max(3, min(9, point_count // 8))
    current_value = float(median([value for _, value in ordered[-recent_width:]]))
    latest_raw_value = float(ordered[-1][1])
    projected_at = latest_at + timedelta(hours=horizon)
    projected_value = current_value + slope * horizon
    result = {
        **base,
        "latest_value": round(latest_raw_value, 4),
        "slope_per_hour": round(slope, 6),
        "normalized_slope_per_hour": round(normalized_slope, 6),
        "projected_value": round(projected_value, 4),
        "projected_at": projected_at,
        "confidence": round(confidence, 3),
        "direction": direction,
    }

    if latest_raw_value < normal_min or latest_raw_value > normal_max:
        threshold = normal_min if latest_raw_value < normal_min else normal_max
        return {
            **result,
            "state": "breached",
            "severity": "critical",
            "threshold_value": threshold,
            "estimated_threshold_at": latest_at,
            "eta_hours": 0.0,
            "confidence": 1.0,
            "direction": "falling" if latest_raw_value < normal_min else "rising",
            "reason": "Le seuil opérationnel est déjà franchi.",
        }

    significant = effect_ratio >= 0.03 and correlation >= 0.28
    if not significant or direction == "stable":
        return {
            **result,
            "state": "stable",
            "severity": "none",
            "direction": "stable",
            "reason": "Aucune dérive directionnelle significative n'est confirmée.",
        }

    threshold = normal_max if direction == "rising" else normal_min
    distance = threshold - current_value
    eta_hours = distance / slope if slope else None
    if eta_hours is None or eta_hours <= 0:
        return {
            **result,
            "state": "stable",
            "severity": "none",
            "reason": "La tendance observée ne converge pas vers un seuil opérationnel.",
        }

    threshold_at = latest_at + timedelta(hours=eta_hours)
    severity = _severity_for_eta(eta_hours)
    common = {
        **result,
        "threshold_value": threshold,
        "estimated_threshold_at": threshold_at,
        "eta_hours": round(eta_hours, 2),
    }
    if (
        eta_hours <= horizon
        and confidence >= settings.drift_confidence_threshold
    ):
        return {
            **common,
            "state": "predicted",
            "severity": severity,
            "reason": (
                "Franchissement probable dans l'horizon avec une tendance "
                "suffisamment cohérente."
            ),
        }
    if (
        eta_hours <= horizon * 2
        and confidence >= settings.drift_watch_confidence
    ):
        return {
            **common,
            "state": "watching",
            "severity": severity,
            "reason": (
                "Dérive à surveiller; le signal n'atteint pas encore le niveau "
                "requis pour une pré-alerte."
            ),
        }
    return {
        **common,
        "state": "stable",
        "severity": "none",
        "reason": "La dérive estimée reste hors de l'horizon de prévision.",
    }


def analyze_asset_drifts(
    db: Session,
    *,
    forecast_hours: int | None = None,
    asset_ids: list[int] | None = None,
    now: datetime | None = None,
) -> list[dict]:
    query = (
        db.query(models.SensorChannel, models.Asset)
        .join(models.Asset, models.Asset.id == models.SensorChannel.asset_id)
        .filter(models.SensorChannel.enabled.is_(True))
    )
    if asset_ids is not None:
        if not asset_ids:
            return []
        query = query.filter(models.SensorChannel.asset_id.in_(asset_ids))
    configured = query.order_by(
        models.Asset.id,
        models.SensorChannel.sort_order,
        models.SensorChannel.id,
    ).all()

    analyses: list[dict] = []
    for channel, asset in configured:
        readings = (
            db.query(models.SensorReading)
            .filter(
                models.SensorReading.asset_id == asset.id,
                models.SensorReading.sensor_type == channel.sensor_key,
            )
            .order_by(models.SensorReading.timestamp.desc())
            .limit(settings.drift_sample_points)
            .all()
        )
        readings.reverse()
        result = analyze_drift_series(
            [reading.value for reading in readings],
            [_as_utc(reading.timestamp) for reading in readings],
            normal_min=channel.normal_min,
            normal_max=channel.normal_max,
            forecast_hours=forecast_hours,
            now=now,
        )
        analyses.append(
            {
                "asset_id": asset.id,
                "asset_code": asset.code,
                "asset_name": asset.name,
                "sensor_key": channel.sensor_key,
                "sensor_label": channel.label,
                "unit": channel.unit,
                **result,
            }
        )
    return sorted(
        analyses,
        key=lambda item: (
            STATE_RANK[item["state"]],
            item["eta_hours"] if item["eta_hours"] is not None else float("inf"),
            item["asset_code"],
            item["sensor_key"],
        ),
    )


def build_drift_overview(
    db: Session,
    *,
    forecast_hours: int | None = None,
    asset_ids: list[int] | None = None,
    now: datetime | None = None,
) -> dict:
    generated_at = _as_utc(now or datetime.now(timezone.utc))
    horizon = forecast_hours or settings.drift_forecast_hours
    analyses = analyze_asset_drifts(
        db,
        forecast_hours=horizon,
        asset_ids=asset_ids,
        now=generated_at,
    )
    states = [item["state"] for item in analyses]
    return {
        "generated_at": generated_at,
        "forecast_hours": horizon,
        "asset_count": len({item["asset_id"] for item in analyses}),
        "channel_count": len(analyses),
        "predicted_count": states.count("predicted"),
        "watching_count": states.count("watching"),
        "breached_count": states.count("breached"),
        "stable_count": states.count("stable"),
        "stale_count": states.count("stale"),
        "insufficient_count": states.count("insufficient"),
        "analyses": analyses,
    }


def _even_sample(
    points: list[tuple[datetime, float]], maximum: int
) -> list[tuple[datetime, float]]:
    if len(points) <= maximum:
        return points
    return [
        points[round(index * (len(points) - 1) / (maximum - 1))]
        for index in range(maximum)
    ]


def _theil_sen_slope(x_values: list[float], y_values: list[float]) -> float:
    slopes = [
        (y_values[right] - y_values[left])
        / (x_values[right] - x_values[left])
        for left in range(len(x_values) - 1)
        for right in range(left + 1, len(x_values))
        if x_values[right] > x_values[left]
    ]
    return float(median(slopes)) if slopes else 0.0


def _correlation(x_values: list[float], y_values: list[float]) -> float:
    x_mean = fmean(x_values)
    y_mean = fmean(y_values)
    numerator = sum(
        (x - x_mean) * (y - y_mean) for x, y in zip(x_values, y_values)
    )
    x_spread = sum((value - x_mean) ** 2 for value in x_values)
    y_spread = sum((value - y_mean) ** 2 for value in y_values)
    denominator = sqrt(x_spread * y_spread)
    return numerator / denominator if denominator else 0.0


def _direction_consistency(
    values: list[float], direction: str, normal_span: float
) -> float:
    if direction == "stable" or len(values) < 2:
        return 0.0
    tolerance = normal_span * 0.001
    changes = [right - left for left, right in zip(values, values[1:])]
    meaningful = [change for change in changes if abs(change) > tolerance]
    if not meaningful:
        return 0.0
    expected_positive = direction == "rising"
    matching = sum((change > 0) == expected_positive for change in meaningful)
    return matching / len(meaningful)


def _severity_for_eta(eta_hours: float) -> str:
    if eta_hours <= 2:
        return "critical"
    if eta_hours <= 8:
        return "high"
    if eta_hours <= 24:
        return "medium"
    return "low"


def _clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
