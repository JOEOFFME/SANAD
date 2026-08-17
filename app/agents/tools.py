from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from statistics import fmean, pstdev
from time import perf_counter
from typing import Callable

from sqlalchemy.orm import Session

from app import models
from app.config import settings
from app.services.documents import find_excerpts
from app.services.drift import build_drift_overview
from app.services.telemetry import build_live_payload
from app.twin.sensor_sim import configured_sensor_specs
from app.twin.topology import get_downstream, get_upstream, simulate_cascade_failure


@dataclass(frozen=True)
class ToolContext:
    db: Session
    run: models.AgentRun
    asset: models.Asset
    incident: models.Incident | None


@dataclass(frozen=True)
class AgentTool:
    name: str
    description: str
    parameters: dict
    handler: Callable[[ToolContext, dict], dict]

    def as_model_tool(self) -> dict:
        return {
            "type": "function",
            "function": {
                "name": self.name,
                "description": self.description,
                "parameters": self.parameters,
            },
        }


def execute_tool(context: ToolContext, name: str, arguments: dict) -> dict:
    safe_arguments = arguments if isinstance(arguments, dict) else {}
    tool = TOOL_REGISTRY.get(name)
    started = perf_counter()
    success = True
    if tool is None:
        success = False
        result = {"error": f"Unknown agent tool: {name}"}
    else:
        try:
            result = tool.handler(context, safe_arguments)
        except Exception as exc:
            success = False
            result = {"error": str(exc)}

    serializable_arguments = _json_safe(safe_arguments)
    serializable_result = _json_safe(result)
    call = models.AgentToolCall(
        run_id=context.run.id,
        tool_name=name,
        arguments=serializable_arguments,
        result=serializable_result,
        success=success,
        duration_ms=max(0, round((perf_counter() - started) * 1000)),
    )
    context.db.add(call)
    context.db.flush()
    return serializable_result


def _json_safe(value: object) -> object:
    if isinstance(value, datetime):
        return _as_utc(value).isoformat()
    if isinstance(value, dict):
        return {str(key): _json_safe(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(item) for item in value]
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def summarize_series(
    values: list[float],
    timestamps: list[datetime],
    normal_range: tuple[float, float],
) -> dict:
    if not values:
        return {"count": 0}
    low, high = normal_range
    mean = fmean(values)
    deviation = pstdev(values) if len(values) > 1 else 0.0
    elapsed_hours = [
        max(0.0, (timestamp - timestamps[0]).total_seconds() / 3600)
        for timestamp in timestamps
    ]
    x_mean = fmean(elapsed_hours)
    denominator = sum((value - x_mean) ** 2 for value in elapsed_hours)
    slope = (
        sum(
            (x - x_mean) * (value - mean)
            for x, value in zip(elapsed_hours, values)
        )
        / denominator
        if denominator
        else 0.0
    )
    span = max(high - low, 0.001)
    normalized_slope = slope / span
    trend = (
        "rising"
        if normalized_slope > 0.02
        else "falling"
        if normalized_slope < -0.02
        else "stable"
    )
    return {
        "count": len(values),
        "minimum": round(min(values), 3),
        "maximum": round(max(values), 3),
        "average": round(mean, 3),
        "standard_deviation": round(deviation, 3),
        "first": round(values[0], 3),
        "latest": round(values[-1], 3),
        "change": round(values[-1] - values[0], 3),
        "slope_per_hour": round(slope, 4),
        "trend": trend,
        "out_of_range_points": sum(value < low or value > high for value in values),
        "normal_range": [low, high],
        "started_at": _as_utc(timestamps[0]).isoformat(),
        "ended_at": _as_utc(timestamps[-1]).isoformat(),
    }


def _latest_telemetry(context: ToolContext, _: dict) -> dict:
    configured = configured_sensor_specs(context.db, context.asset.id)
    channels = [
        item
        for item in build_live_payload(context.db)
        if item["asset_id"] == context.asset.id
    ]
    received = {item["sensor_type"] for item in channels}
    missing = [
        spec["sensor_key"]
        for spec in configured
        if spec["sensor_key"] not in received
    ]
    return {
        "asset": context.asset.code,
        "channels": channels,
        "channel_count": len(channels),
        "configured_channel_count": len(configured),
        "missing_channels": missing,
        "missing_channel_count": len(missing),
        "anomaly_count": sum(bool(item["anomaly"]) for item in channels),
        "silent_count": sum(bool(item["silent"]) for item in channels),
        "cascade_risk": any(bool(item["cascade_risk"]) for item in channels),
    }


def _analyze_sensor_chart(context: ToolContext, arguments: dict) -> dict:
    configured = {
        spec["sensor_key"]: spec
        for spec in configured_sensor_specs(context.db, context.asset.id)
    }
    requested_sensor = arguments.get("sensor_type")
    if requested_sensor and requested_sensor not in configured:
        raise ValueError(f"Unsupported sensor type: {requested_sensor}")
    window_hours = max(
        1,
        min(int(arguments.get("window_hours", settings.agent_chart_window_hours)), 720),
    )
    cutoff = datetime.now(timezone.utc) - timedelta(hours=window_hours)
    query = context.db.query(models.SensorReading).filter(
        models.SensorReading.asset_id == context.asset.id,
    )
    if requested_sensor:
        query = query.filter(models.SensorReading.sensor_type == requested_sensor)
    rows = (
        query.filter(models.SensorReading.timestamp >= cutoff)
        .order_by(models.SensorReading.timestamp)
        .all()
    )
    using_last_available_history = not rows
    if using_last_available_history:
        rows = list(
            reversed(
                query.order_by(models.SensorReading.timestamp.desc())
                .limit(1500)
                .all()
            )
        )
    grouped: dict[str, list[models.SensorReading]] = defaultdict(list)
    for row in rows:
        if row.sensor_type in configured:
            grouped[row.sensor_type].append(row)

    channels = {}
    for sensor_type, channel in grouped.items():
        values = [row.value for row in channel]
        timestamps = [_as_utc(row.timestamp) for row in channel]
        spec = configured[sensor_type]
        summary = summarize_series(
            values,
            timestamps,
            (spec["normal_min"], spec["normal_max"]),
        )
        summary["label"] = spec["label"]
        summary["unit"] = spec["unit"]
        step = max(1, len(channel) // 24)
        summary["samples"] = [
            {
                "timestamp": _as_utc(row.timestamp).isoformat(),
                "value": round(row.value, 3),
                "unit": row.unit,
            }
            for row in channel[::step][-24:]
        ]
        channels[sensor_type] = summary
    return {
        "asset": context.asset.code,
        "window_hours": window_hours,
        "using_last_available_history": using_last_available_history,
        "channels": channels,
    }


def _predict_sensor_drift(context: ToolContext, arguments: dict) -> dict:
    forecast_hours = max(
        1,
        min(
            int(arguments.get("forecast_hours", settings.drift_forecast_hours)),
            720,
        ),
    )
    return build_drift_overview(
        context.db,
        forecast_hours=forecast_hours,
        asset_ids=[context.asset.id],
    )


def _inspect_incidents(context: ToolContext, arguments: dict) -> dict:
    limit = max(1, min(int(arguments.get("limit", 12)), 50))
    incidents = (
        context.db.query(models.Incident)
        .filter(models.Incident.asset_id == context.asset.id)
        .order_by(models.Incident.created_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "open_count": sum(not incident.resolved for incident in incidents),
        "current_incident_id": context.incident.id if context.incident else None,
        "incidents": [
            {
                "id": incident.id,
                "symptom": incident.symptom_text,
                "risk_level": incident.risk_level,
                "diagnosis": incident.diagnosis,
                "fix_steps": incident.fix_steps,
                "acknowledged": incident.acknowledged,
                "resolved": incident.resolved,
                "created_at": _as_utc(incident.created_at).isoformat(),
            }
            for incident in incidents
        ],
    }


def _inspect_topology(context: ToolContext, arguments: dict) -> dict:
    hops = max(1, min(int(arguments.get("hops", 3)), 10))
    return {
        "upstream": get_upstream(context.db, context.asset.id, hops),
        "downstream": get_downstream(context.db, context.asset.id, hops),
        "cascade": simulate_cascade_failure(context.db, context.asset.id, hops),
    }


def _search_documentation(context: ToolContext, arguments: dict) -> dict:
    query = str(arguments.get("query") or context.run.query or "").strip()
    if not query and context.incident:
        query = context.incident.symptom_text
    if not query:
        query = "vibration temperature débit maintenance alarme"
    documents = (
        context.db.query(models.AssetDocument)
        .filter(
            models.AssetDocument.asset_id == context.asset.id,
            models.AssetDocument.status == "ready",
        )
        .order_by(models.AssetDocument.created_at.desc())
        .all()
    )
    matches = []
    for document in documents:
        for excerpt in find_excerpts(document.extracted_text, query, limit=3):
            matches.append(
                {
                    "document_id": document.id,
                    "title": document.title,
                    "excerpt": excerpt,
                }
            )
    return {
        "query": query,
        "document_count": len(documents),
        "matches": matches[:8],
    }


def _recall_memory(context: ToolContext, arguments: dict) -> dict:
    limit = max(1, min(int(arguments.get("limit", 8)), 25))
    memories = (
        context.db.query(models.AgentMemory)
        .filter(models.AgentMemory.asset_id == context.asset.id)
        .order_by(models.AgentMemory.updated_at.desc())
        .limit(limit)
        .all()
    )
    return {
        "memories": [
            {
                "id": memory.id,
                "category": memory.category,
                "content": memory.content,
                "confidence": memory.confidence,
                "updated_at": _as_utc(memory.updated_at).isoformat(),
            }
            for memory in memories
        ]
    }


TOOL_REGISTRY: dict[str, AgentTool] = {
    "latest_telemetry": AgentTool(
        name="latest_telemetry",
        description="Read the latest sensor state, anomalies, silence and cascade risk for the asset.",
        parameters={"type": "object", "properties": {}, "additionalProperties": False},
        handler=_latest_telemetry,
    ),
    "analyze_sensor_chart": AgentTool(
        name="analyze_sensor_chart",
        description="Read an asset chart and calculate trend, slope, variation and out-of-range points.",
        parameters={
            "type": "object",
            "properties": {
                "sensor_type": {
                    "type": "string",
                    "description": "Configured sensor key for the current asset.",
                },
                "window_hours": {"type": "integer", "minimum": 1, "maximum": 720},
            },
            "additionalProperties": False,
        },
        handler=_analyze_sensor_chart,
    ),
    "predict_sensor_drift": AgentTool(
        name="predict_sensor_drift",
        description=(
            "Forecast configured sensor drift, confidence and estimated threshold "
            "crossing time. Stale or insufficient data never produces a prediction."
        ),
        parameters={
            "type": "object",
            "properties": {
                "forecast_hours": {
                    "type": "integer",
                    "minimum": 1,
                    "maximum": 720,
                }
            },
            "additionalProperties": False,
        },
        handler=_predict_sensor_drift,
    ),
    "inspect_incidents": AgentTool(
        name="inspect_incidents",
        description="Read open and historical incidents, diagnoses and corrective actions for the asset.",
        parameters={
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 50}},
            "additionalProperties": False,
        },
        handler=_inspect_incidents,
    ),
    "inspect_topology": AgentTool(
        name="inspect_topology",
        description="Inspect upstream/downstream assets and calculate the cascade impact of this asset.",
        parameters={
            "type": "object",
            "properties": {"hops": {"type": "integer", "minimum": 1, "maximum": 10}},
            "additionalProperties": False,
        },
        handler=_inspect_topology,
    ),
    "search_documentation": AgentTool(
        name="search_documentation",
        description="Search technical documents attached to the asset for evidence relevant to a symptom.",
        parameters={
            "type": "object",
            "properties": {"query": {"type": "string", "minLength": 3, "maxLength": 1000}},
            "additionalProperties": False,
        },
        handler=_search_documentation,
    ),
    "recall_memory": AgentTool(
        name="recall_memory",
        description="Recall prior validated analyses and operational history retained for this asset.",
        parameters={
            "type": "object",
            "properties": {"limit": {"type": "integer", "minimum": 1, "maximum": 25}},
            "additionalProperties": False,
        },
        handler=_recall_memory,
    ),
}


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
