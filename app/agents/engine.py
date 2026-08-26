import json
import re
import time
from datetime import datetime, timedelta, timezone

import httpx
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import models
from app.agents.tools import TOOL_REGISTRY, ToolContext, execute_tool
from app.config import settings
from app.database import SessionLocal


class AgentModelUnavailable(RuntimeError):
    pass


BASELINE_TOOLS: tuple[tuple[str, dict], ...] = (
    ("latest_telemetry", {}),
    ("analyze_sensor_chart", {"window_hours": settings.agent_chart_window_hours}),
    ("predict_sensor_drift", {"forecast_hours": settings.drift_forecast_hours}),
    ("inspect_incidents", {"limit": 12}),
    ("inspect_topology", {"hops": 3}),
    ("recall_memory", {"limit": 8}),
)


def queue_agent_run(
    db: Session,
    *,
    asset_id: int,
    trigger: str,
    incident_id: int | None = None,
    query: str | None = None,
) -> models.AgentRun:
    asset = db.get(models.Asset, asset_id)
    if asset is None:
        raise LookupError("Asset not found.")
    if incident_id is not None:
        incident = db.get(models.Incident, incident_id)
        if incident is None or incident.asset_id != asset_id:
            raise LookupError("Incident not found for this asset.")
    run = models.AgentRun(
        asset_id=asset_id,
        incident_id=incident_id,
        trigger=trigger,
        status="pending",
        severity="unknown",
        query=query,
        evidence={},
    )
    db.add(run)
    db.flush()
    return run


def _select_model(trigger: str, baseline_severity: str) -> str:
    """Cheap model for background reviews, Opus only when it matters."""
    if trigger in {"incident", "manual"} or baseline_severity == "critical":
        return settings.agent_model_escalate
    return settings.agent_model_fast


def execute_agent_run(run_id: int) -> None:
    with SessionLocal() as db:
        claimed = (
            db.query(models.AgentRun)
            .filter(
                models.AgentRun.id == run_id,
                models.AgentRun.status == "pending",
            )
            .update(
                {
                    "status": "running",
                    "started_at": datetime.now(timezone.utc),
                    "error": None,
                },
                synchronize_session=False,
            )
        )
        db.commit()
        if not claimed:
            return

        run = db.get(models.AgentRun, run_id)
        if run is None or run.asset is None:
            return
        context = ToolContext(
            db=db,
            run=run,
            asset=run.asset,
            incident=run.incident,
        )

        try:
            evidence = {
                name: execute_tool(context, name, arguments)
                for name, arguments in BASELINE_TOOLS
            }
            if run.incident_id is not None or run.query:
                evidence["search_documentation"] = execute_tool(
                    context,
                    "search_documentation",
                    {"query": run.query or run.incident.symptom_text},
                )
            run.evidence = evidence
            run.severity = _derive_severity(evidence)
            baseline_severity = run.severity

            if run.trigger == "scheduled" and run.severity == "normal":
                run.summary = _nominal_summary(run.asset, evidence)
                run.confidence = 0.96
                run.status = "completed"
            elif _is_telemetry_gap_only(run.trigger, evidence):
                run.summary = _telemetry_gap_summary(run.asset, evidence)
                run.confidence = 0.99
                run.status = "completed"
            else:
                if not settings.openrouter_api_key:
                    raise AgentModelUnavailable(
                        "Le modèle agent n'est pas configuré; aucune réponse n'a été produite."
                    )
                model_name = _select_model(run.trigger, baseline_severity)
                model_result = _reason_with_model(context, evidence, model_name)
                _require_evidence_consistency(model_result, baseline_severity)
                run.summary = _ground_model_summary(
                    model_result["summary"],
                    evidence,
                )
                run.severity = model_result["severity"]
                run.confidence = model_result["confidence"]
                run.model_name = model_name
                run.status = "completed"

            if run.summary and (run.model_name or run.trigger in {"incident", "manual"}):
                memory_content = (
                    model_result["memory"]
                    if run.status == "completed" and run.model_name
                    else run.summary
                )
                _store_memory(db, run, memory_content)
                _attach_to_incident(run)
        except AgentModelUnavailable as exc:
            run.status = "model_unavailable"
            run.summary = None
            run.error = str(exc)
        except Exception as exc:
            db.rollback()
            run = db.get(models.AgentRun, run_id)
            if run is not None:
                run.status = "failed"
                run.summary = None
                run.error = str(exc)[:2000]
        finally:
            if run is not None:
                run.completed_at = datetime.now(timezone.utc)
                db.commit()


def get_agent_status(db: Session) -> dict:
    active = (
        db.query(models.AgentRun)
        .filter(models.AgentRun.status == "running")
        .order_by(models.AgentRun.started_at.desc())
        .first()
    )
    last_run = (
        db.query(models.AgentRun)
        .filter(models.AgentRun.status != "pending")
        .order_by(models.AgentRun.created_at.desc())
        .first()
    )
    last_scheduled = (
        db.query(models.AgentRun)
        .filter(models.AgentRun.trigger == "scheduled")
        .order_by(models.AgentRun.created_at.desc())
        .first()
    )
    pending = (
        db.query(models.AgentRun)
        .filter(models.AgentRun.status == "pending")
        .count()
    )
    attention_since = datetime.now(timezone.utc) - timedelta(hours=24)
    latest_run_by_asset = (
        db.query(
            models.AgentRun.asset_id,
            func.max(models.AgentRun.id).label("latest_run_id"),
        )
        .filter(
            models.AgentRun.asset_id.is_not(None),
            models.AgentRun.created_at >= attention_since,
            models.AgentRun.status.in_(("completed", "model_unavailable")),
        )
        .group_by(models.AgentRun.asset_id)
        .subquery()
    )
    attention = (
        db.query(models.AgentRun)
        .join(
            latest_run_by_asset,
            models.AgentRun.id == latest_run_by_asset.c.latest_run_id,
        )
        .filter(
            models.AgentRun.severity.in_(("warning", "critical")),
        )
        .count()
    )
    next_review = (
        _as_utc(last_scheduled.created_at)
        + timedelta(minutes=settings.agent_review_interval_minutes)
        if last_scheduled
        else datetime.now(timezone.utc)
    )
    state = (
        "analyzing"
        if active or pending
        else "attention"
        if attention
        else "model_unavailable"
        if last_run and last_run.status == "model_unavailable"
        else "idle"
    )
    return {
        "state": state,
        "pending_runs": pending,
        "attention_runs": attention,
        "review_interval_minutes": settings.agent_review_interval_minutes,
        "next_review_at": next_review,
        "active_run": active,
        "last_run": last_run,
    }


def _reason_with_model(context: ToolContext, evidence: dict, model_name: str) -> dict:
    messages: list[dict] = [
        {
            "role": "system",
            "content": (
                "Tu es l'agent opérationnel SANAD d'une ligne de concassage. "
                "Tu travailles à partir d'outils auditables, de mesures réelles et de mémoire persistante. "
                "Réponds en français. N'invente aucune mesure, cause, instruction de manuel ou certitude. "
                "Ne recommande jamais de contourner un interverrouillage. Toute inspection mécanique exige "
                    "la consignation du site. Un capteur silencieux rend l'état non nominal et impose au minimum "
                    "une sévérité warning. Tu ne peux jamais réduire la sévérité établie par les preuves de base. "
                    "Si des canaux sont silencieux, distingue les dernières valeurs historiques dans leurs plages "
                    "de l'état opérationnel actuel et ne qualifie jamais l'actif d'état nominal. "
                    "Utilise les outils si une preuve manque. À la fin, retourne uniquement "
                    "un JSON avec summary, severity (normal|warning|critical|unknown), confidence (0..1) et memory."
                    " Les preuves de base proviennent déjà des outils de lecture SANAD; ne relance un outil "
                    "que si une information indispensable manque réellement."
                ),
        },
        {
            "role": "user",
            "content": json.dumps(
                {
                    "asset": {
                        "id": context.asset.id,
                        "code": context.asset.code,
                        "name": context.asset.name,
                        "type": context.asset.asset_type,
                    },
                    "trigger": context.run.trigger,
                    "question": context.run.query,
                    "incident": (
                        {
                            "id": context.incident.id,
                            "symptom": context.incident.symptom_text,
                            "risk_level": context.incident.risk_level,
                        }
                        if context.incident
                        else None
                    ),
                    "baseline_evidence": _compact_evidence_for_model(evidence),
                },
                ensure_ascii=False,
            ),
        },
    ]
    tools = [tool.as_model_tool() for tool in TOOL_REGISTRY.values()]

    used_model_tools = False
    for _ in range(2):
        message = _llm_completion(
            messages,
            [] if used_model_tools else tools,
            model_name,
            json_mode=used_model_tools,
        )
        tool_calls = message.get("tool_calls") or []
        if not tool_calls:
            if not used_model_tools:
                messages.append({"role": "assistant", "content": message.get("content")})
                messages.append(
                    {
                        "role": "user",
                        "content": (
                            "Reformate ta réponse précédente strictement en JSON valide "
                            "avec les clés summary, severity, confidence, memory. "
                            "Aucun texte hors JSON."
                        ),
                    }
                )
                used_model_tools = True
                continue
            return _parse_model_result(message.get("content"), context.run.severity)

        messages.append(
            {
                "role": "assistant",
                "content": message.get("content"),
                "tool_calls": tool_calls,
            }
        )
        for call in tool_calls:
            function = call.get("function") or {}
            name = function.get("name", "")
            try:
                arguments = json.loads(function.get("arguments") or "{}")
            except json.JSONDecodeError:
                arguments = {}
            result = execute_tool(context, name, arguments)
            messages.append(
                {
                    "role": "tool",
                    "tool_call_id": call.get("id"),
                    "name": name,
                    "content": json.dumps(
                        _compact_tool_result(name, result),
                        ensure_ascii=False,
                    ),
                }
            )
        used_model_tools = True
    raise AgentModelUnavailable(
        "Le modèle n'a pas terminé son analyse après le cycle d'outils autorisé."
    )
def _llm_completion(
    messages: list[dict],
    tools: list[dict],
    model_name: str,
    *,
    json_mode: bool = False,
) -> dict:
    last_error: Exception | None = None
    for attempt in range(3):
        payload = {
            "model": model_name,
            "temperature": 0.05,
            "max_tokens": 2000,
            "messages": messages,
        }
        if tools:
            payload.update({"tools": tools, "tool_choice": "auto"})
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        try:
            response = httpx.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.openrouter_api_key}",
                    "HTTP-Referer": "https://sanad-indus.local",
                    "X-Title": "SANADIndus Agent",
                },
                json=payload,
                timeout=35,
            )
        except httpx.RequestError as exc:
            last_error = exc
            if attempt < 2:
                time.sleep(1.5 * (attempt + 1))
                continue
            break

        if response.status_code in {408, 429, 500, 502, 503, 504} and attempt < 2:
            last_error = httpx.HTTPStatusError(
                "Temporary model provider error.",
                request=response.request,
                response=response,
            )
            time.sleep(_retry_delay_seconds(response, attempt))
            continue
        try:
            response.raise_for_status()
            return response.json()["choices"][0]["message"]
        except (httpx.HTTPError, KeyError, ValueError) as exc:
            body = response.text[:500]
            last_error = RuntimeError(f"{exc} | model={model_name} | body={body}")
            break

    raise AgentModelUnavailable(
        f"Le modèle agent est indisponible; aucune réponse n'a été produite. ({last_error})"
    )

def _compact_evidence_for_model(evidence: dict) -> dict:
    return {
        tool_name: _compact_tool_result(tool_name, result)
        for tool_name, result in evidence.items()
    }


def _compact_tool_result(tool_name: str, result: dict) -> dict:
    if tool_name != "analyze_sensor_chart":
        return result
    channels = result.get("channels")
    if not isinstance(channels, dict):
        return result
    return {
        **result,
        "channels": {
            sensor_key: {
                key: value
                for key, value in channel.items()
                if key != "samples"
            }
            for sensor_key, channel in channels.items()
            if isinstance(channel, dict)
        },
    }


def _retry_delay_seconds(response: httpx.Response, attempt: int) -> float:
    header_values = [
        response.headers.get("Retry-After", ""),
        response.headers.get("x-ratelimit-reset-tokens", ""),
    ]
    for value in header_values:
        match = re.search(r"(\d+(?:\.\d+)?)\s*s?", value, re.I)
        if match:
            return min(15.0, max(0.25, float(match.group(1)) + 0.25))
    try:
        error_message = (response.json().get("error") or {}).get("message", "")
    except ValueError:
        error_message = ""
    match = re.search(r"try again in\s*(\d+(?:\.\d+)?)\s*s", error_message, re.I)
    if match:
        return min(15.0, max(0.25, float(match.group(1)) + 0.25))
    return min(8.0, 1.5 * (attempt + 1))


def _parse_model_result(content: str | None, fallback_severity: str) -> dict:
    if not content:
        raise AgentModelUnavailable("Le modèle n'a retourné aucune réponse.")
    cleaned = content.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:].strip()
    try:
        payload = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise AgentModelUnavailable(
            "La réponse du modèle n'est pas exploitable; aucune réponse n'a été publiée."
        ) from exc
    summary = str(payload.get("summary") or "").strip()
    if not summary:
        raise AgentModelUnavailable("Le modèle n'a fourni aucune synthèse exploitable.")
    severity = payload.get("severity")
    if severity not in {"normal", "warning", "critical", "unknown"}:
        severity = fallback_severity
    try:
        confidence = float(payload.get("confidence", 0.5))
    except (TypeError, ValueError):
        confidence = 0.5
    return {
        "summary": summary,
        "severity": severity,
        "confidence": max(0.0, min(confidence, 1.0)),
        "memory": str(payload.get("memory") or summary).strip(),
    }


def _derive_severity(evidence: dict) -> str:
    telemetry = evidence.get("latest_telemetry", {})
    drift = evidence.get("predict_sensor_drift", {})
    incidents = evidence.get("inspect_incidents", {})
    if telemetry.get("anomaly_count", 0) > 0 or drift.get("breached_count", 0) > 0:
        return "critical"
    if (
        telemetry.get("silent_count", 0) > 0
        or telemetry.get("missing_channel_count", 0) > 0
        or telemetry.get("cascade_risk")
        or drift.get("predicted_count", 0) > 0
        or incidents.get("open_count", 0) > 0
    ):
        return "warning"
    if telemetry.get("channel_count", 0) == 0:
        return "unknown"
    return "normal"


def _is_telemetry_gap_only(trigger: str, evidence: dict) -> bool:
    if trigger not in {"scheduled", "anomaly", "drift"}:
        return False
    telemetry = evidence.get("latest_telemetry", {})
    incidents = evidence.get("inspect_incidents", {})
    has_gap = (
        telemetry.get("silent_count", 0) > 0
        or telemetry.get("missing_channel_count", 0) > 0
        or telemetry.get("channel_count", 0) == 0
    )
    return bool(
        has_gap
        and telemetry.get("anomaly_count", 0) == 0
        and not telemetry.get("cascade_risk")
        and incidents.get("open_count", 0) == 0
    )


def _require_evidence_consistency(
    model_result: dict,
    baseline_severity: str,
) -> None:
    ranks = {"unknown": 0, "normal": 0, "warning": 1, "critical": 2}
    contradicts_non_nominal_state = ranks[baseline_severity] > 0 and re.search(
        r"\best(?:\s+actuellement)?\s+en\s+état\s+nominal\b|"
        r"\bl['’]état\s+(?:actuel\s+)?est\s+nominal\b",
        model_result.get("summary", ""),
        re.I,
    )
    if (
        ranks[model_result["severity"]] < ranks[baseline_severity]
        or contradicts_non_nominal_state
    ):
        raise AgentModelUnavailable(
            "La réponse du modèle contredit les preuves opérationnelles; "
            "aucune réponse n'a été publiée."
        )


def _ground_model_summary(summary: str, evidence: dict) -> str:
    telemetry = evidence.get("latest_telemetry", {})
    drift = evidence.get("predict_sensor_drift", {})
    incidents = evidence.get("inspect_incidents", {})
    facts = []
    if telemetry.get("anomaly_count", 0):
        facts.append(
            f"Observation automatique : {telemetry['anomaly_count']} canal(aux) hors plage."
        )
    if telemetry.get("silent_count", 0):
        facts.append(
            f"Observation automatique : {telemetry['silent_count']} canal(aux) silencieux; "
            "l'état ne peut pas être déclaré nominal."
        )
    if telemetry.get("missing_channel_count", 0):
        missing = ", ".join(telemetry.get("missing_channels", []))
        facts.append(
            f"Observation automatique : {telemetry['missing_channel_count']} "
            f"canal(aux) configuré(s) sans mesure ({missing}); "
            "l'état ne peut pas être déclaré nominal."
        )
    if telemetry.get("cascade_risk"):
        facts.append("Un risque de propagation en aval est actif.")
    if drift.get("predicted_count", 0):
        predictions = [
            item
            for item in drift.get("analyses", [])
            if item.get("state") == "predicted"
        ]
        details = ", ".join(
            f"{item['sensor_label']} vers {item['threshold_value']} {item['unit']} "
            f"dans environ {item['eta_hours']} h"
            for item in predictions[:3]
        )
        facts.append(f"Pré-alerte de dérive confirmée : {details}.")
    if incidents.get("open_count", 0):
        facts.append(f"{incidents['open_count']} incident(s) reste(nt) ouvert(s).")
    return " ".join([*facts, summary]).strip()


def _nominal_summary(asset: models.Asset, evidence: dict) -> str:
    channels = evidence["latest_telemetry"].get("channel_count", 0)
    return (
        f"Revue automatique de {asset.code} terminée. "
        f"Les {channels} canaux disponibles sont dans leur plage opérationnelle, "
        "sans incident ouvert ni risque de cascade détecté."
    )


def _telemetry_gap_summary(asset: models.Asset, evidence: dict) -> str:
    telemetry = evidence.get("latest_telemetry", {})
    silent = telemetry.get("silent_count", 0)
    missing = telemetry.get("missing_channel_count", 0)
    details = []
    if silent:
        details.append(f"{silent} canal(aux) silencieux")
    if missing:
        details.append(f"{missing} canal(aux) configuré(s) sans mesure")
    gap = " et ".join(details) or "aucun canal frais disponible"
    return (
        f"Revue autonome de {asset.code} : {gap}. "
        "L'état ne peut pas être déclaré nominal et les valeurs historiques ne permettent "
        "pas de diagnostic mécanique actuel. Vérifier l'alimentation des capteurs, la passerelle "
        "MQTT, le réseau et les horodatages avant toute conclusion procédé."
    )


def _store_memory(
    db: Session,
    run: models.AgentRun,
    content: str,
) -> None:
    category = {
        "incident": "incident_analysis",
        "anomaly": "anomaly_analysis",
        "drift": "predictive_drift",
        "manual": "operator_exchange",
        "scheduled": "health_review",
    }[run.trigger]
    memory = models.AgentMemory(
        asset_id=run.asset_id,
        source_run_id=run.id,
        category=category,
        content=content,
        evidence={
            "severity": run.severity,
            "trigger": run.trigger,
            "incident_id": run.incident_id,
        },
        confidence=run.confidence or 0.5,
    )
    db.add(memory)


def _attach_to_incident(run: models.AgentRun) -> None:
    if run.incident is None or run.incident.diagnosis:
        return
    run.incident.diagnosis = (
        f"[Analyse agent SANAD à valider]\n{run.summary}"
    )
    run.incident.updated_at = datetime.now(timezone.utc)


def _as_utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)