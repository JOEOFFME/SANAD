import json
from datetime import datetime, timezone

import httpx
from sqlalchemy.orm import Session

from app import models, schemas
from app.config import settings
from app.services.documents import find_excerpts
from app.services.telemetry import build_live_payload


class DiagnosticModelUnavailable(RuntimeError):
    pass


def diagnose(
    db: Session, payload: schemas.DiagnosticRequest
) -> schemas.DiagnosticResponse:
    if not settings.groq_api_key:
        raise DiagnosticModelUnavailable(
            "Le modèle de diagnostic n'est pas configuré."
        )

    asset = db.get(models.Asset, payload.asset_id)
    if asset is None:
        raise LookupError("Asset not found.")

    live = [
        item
        for item in build_live_payload(db)
        if item["asset_id"] == payload.asset_id
    ]
    incidents = (
        db.query(models.Incident)
        .filter(models.Incident.asset_id == payload.asset_id)
        .order_by(models.Incident.created_at.desc())
        .limit(10)
        .all()
    )
    upstream = [
        edge.from_asset
        for edge in db.query(models.TopologyEdge)
        .filter(models.TopologyEdge.to_asset_id == payload.asset_id)
        .all()
    ]
    downstream = [
        edge.to_asset
        for edge in db.query(models.TopologyEdge)
        .filter(models.TopologyEdge.from_asset_id == payload.asset_id)
        .all()
    ]
    documents = (
        db.query(models.AssetDocument)
        .filter(
            models.AssetDocument.asset_id == payload.asset_id,
            models.AssetDocument.status == "ready",
        )
        .order_by(models.AssetDocument.created_at.desc())
        .all()
    )

    sources: list[schemas.DiagnosticSource] = []
    excerpts: list[str] = []
    for document in documents:
        for excerpt in find_excerpts(document.extracted_text, payload.query):
            excerpts.append(excerpt)
            sources.append(
                schemas.DiagnosticSource(
                    label=document.title,
                    document_id=document.id,
                    excerpt=excerpt,
                )
            )

    anomalies = [item for item in live if item["anomaly"]]
    silent = [item for item in live if item["silent"]]
    severity = (
        "critical"
        if anomalies
        else "warning"
        if silent or any(not incident.resolved for incident in incidents)
        else "normal"
        if live
        else "unknown"
    )
    confidence = min(
        0.95,
        0.35
        + (0.25 if live else 0)
        + (0.2 if excerpts else 0)
        + (0.1 if incidents else 0)
        + (0.05 if upstream or downstream else 0),
    )

    context = _context(
        asset, payload.query, live, incidents, upstream, downstream, excerpts
    )
    answer = _call_groq(context)
    if not answer:
        raise DiagnosticModelUnavailable(
            "Le modèle de diagnostic est temporairement indisponible."
        )

    if live:
        sources.insert(
            0,
            schemas.DiagnosticSource(
                label="Historique capteur SANAD",
                excerpt="; ".join(
                    f"{item['sensor_type']}: {item['value']} {item['unit']}"
                    for item in live
                ),
            ),
        )

    return schemas.DiagnosticResponse(
        answer=answer,
        confidence=round(confidence, 2),
        severity=severity,
        sources=sources[:6],
        generated_at=datetime.now(timezone.utc),
    )


def _context(asset, query, live, incidents, upstream, downstream, excerpts) -> str:
    return f"""You are SANAD's industrial maintenance assistant.
Answer in French. Use only the supplied operational evidence. Separate observations,
likely causes, immediate safe checks, and escalation. Never invent a measurement,
manual instruction, or certainty. Explicitly say when documentation does not cover
the symptom. Do not advise bypassing a safety interlock.

Asset: {asset.code} - {asset.name} ({asset.asset_type})
Operator question: {query}
Latest telemetry: {json.dumps(live, ensure_ascii=False)}
Recent incidents: {json.dumps([{"symptom": i.symptom_text, "diagnosis": i.diagnosis, "resolved": i.resolved} for i in incidents], ensure_ascii=False)}
Upstream assets: {", ".join(a.code for a in upstream) or "none"}
Downstream assets: {", ".join(a.code for a in downstream) or "none"}
Relevant documentation excerpts:
{chr(10).join(excerpts) if excerpts else "No matching documentation excerpt."}
"""


def _call_groq(context: str) -> str | None:
    try:
        response = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={"Authorization": f"Bearer {settings.groq_api_key}"},
            json={
            "model": settings.groq_model,
            "temperature": 0.1,
            "max_tokens": 700,
            "messages": [{"role": "user", "content": context}],
            },
            timeout=25,
        )
        response.raise_for_status()
        result = response.json()
        return result["choices"][0]["message"]["content"].strip()
    except (httpx.HTTPError, KeyError, ValueError):
        return None
