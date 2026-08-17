import asyncio
from contextlib import suppress
from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from app import models
from app.agents.engine import execute_agent_run, queue_agent_run
from app.config import settings
from app.database import SessionLocal
from app.logging_config import setup_logging
from app.services.drift import build_drift_overview
from app.services.telemetry import build_live_payload


log = setup_logging("agent-supervisor")
SUPERVISOR_LOCK_ID = 0x53414E4144
_supervisor_task: asyncio.Task | None = None
_stop_event: asyncio.Event | None = None
_next_drift_scan_at: datetime | None = None


async def start_agent_supervisor() -> None:
    global _supervisor_task, _stop_event
    if not settings.agent_enabled or (
        _supervisor_task is not None and not _supervisor_task.done()
    ):
        return
    _stop_event = asyncio.Event()
    _supervisor_task = asyncio.create_task(_supervisor_loop())
    log.info(
        "Agent supervisor started (review every %s minutes).",
        settings.agent_review_interval_minutes,
    )


async def stop_agent_supervisor() -> None:
    global _supervisor_task, _stop_event
    if _supervisor_task is None:
        return
    if _stop_event is not None:
        _stop_event.set()
    _supervisor_task.cancel()
    with suppress(asyncio.CancelledError):
        await _supervisor_task
    _supervisor_task = None
    _stop_event = None


async def _supervisor_loop() -> None:
    await asyncio.sleep(2)
    while True:
        try:
            await asyncio.to_thread(run_supervisor_cycle)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Agent supervisor cycle failed.")

        if _stop_event is None:
            return
        try:
            await asyncio.wait_for(
                _stop_event.wait(),
                timeout=settings.agent_supervisor_poll_seconds,
            )
            return
        except TimeoutError:
            continue


def run_supervisor_cycle() -> None:
    now = datetime.now(timezone.utc)
    with SessionLocal.begin() as db:
        if not _acquire_cycle_lock(db):
            log.debug("Another worker owns the agent supervisor cycle.")
            return
        _recover_abandoned_runs(db, now)
        _queue_unhandled_incidents(db)
        abnormal_assets = _queue_new_anomalies(db, now)
        abnormal_assets.update(_queue_predictive_drifts(db, now))
        _queue_due_reviews(db, now, abnormal_assets)

    with SessionLocal() as db:
        pending = (
            db.query(models.AgentRun.id)
            .filter(models.AgentRun.status == "pending")
            .order_by(
                models.AgentRun.incident_id.desc().nullslast(),
                models.AgentRun.created_at,
            )
            .limit(1)
            .all()
        )
    for (run_id,) in pending:
        execute_agent_run(run_id)


def _recover_abandoned_runs(db, now: datetime) -> None:
    """Close runs left behind by a worker crash or a terminated process."""
    timeout = max(settings.agent_review_interval_minutes, 10)
    cutoff = now - timedelta(minutes=timeout)
    abandoned = (
        db.query(models.AgentRun)
        .filter(
            models.AgentRun.status == "running",
            models.AgentRun.started_at < cutoff,
        )
        .all()
    )
    for run in abandoned:
        run.status = "failed"
        run.summary = None
        run.error = f"Agent execution recovered after exceeding {timeout} minutes."
        run.completed_at = now
    if abandoned:
        log.warning("Recovered %s abandoned agent run(s).", len(abandoned))


def _acquire_cycle_lock(db) -> bool:
    if db.get_bind().dialect.name != "postgresql":
        return True
    return bool(
        db.execute(
            text("SELECT pg_try_advisory_xact_lock(:lock_id)"),
            {"lock_id": SUPERVISOR_LOCK_ID},
        ).scalar()
    )


def _queue_unhandled_incidents(db) -> None:
    incidents = (
        db.query(models.Incident)
        .filter(models.Incident.resolved.is_(False))
        .order_by(models.Incident.created_at)
        .all()
    )
    for incident in incidents:
        exists = (
            db.query(models.AgentRun.id)
            .filter(
                models.AgentRun.incident_id == incident.id,
                models.AgentRun.trigger == "incident",
            )
            .first()
        )
        if not exists:
            queue_agent_run(
                db,
                asset_id=incident.asset_id,
                incident_id=incident.id,
                trigger="incident",
                query=incident.symptom_text,
            )


def _queue_new_anomalies(db, now: datetime) -> set[int]:
    abnormal_assets: set[int] = set()
    for item in build_live_payload(db):
        if item["anomaly"] or item["silent"] or item["cascade_risk"]:
            abnormal_assets.add(item["asset_id"])

    cooldown = now - timedelta(minutes=settings.agent_anomaly_cooldown_minutes)
    for asset_id in abnormal_assets:
        recent = (
            db.query(models.AgentRun.id)
            .filter(
                models.AgentRun.asset_id == asset_id,
                models.AgentRun.trigger == "anomaly",
                models.AgentRun.created_at >= cooldown,
            )
            .first()
        )
        if not recent:
            queue_agent_run(db, asset_id=asset_id, trigger="anomaly")
    return abnormal_assets


def _queue_predictive_drifts(db, now: datetime) -> set[int]:
    global _next_drift_scan_at
    if not settings.drift_detection_enabled:
        return set()
    if _next_drift_scan_at is not None and now < _next_drift_scan_at:
        return set()
    _next_drift_scan_at = now + timedelta(
        seconds=settings.drift_scan_interval_seconds
    )

    overview = build_drift_overview(
        db,
        forecast_hours=settings.drift_forecast_hours,
        now=now,
    )
    by_asset: dict[int, list[dict]] = {}
    for item in overview["analyses"]:
        if item["state"] == "predicted":
            by_asset.setdefault(item["asset_id"], []).append(item)

    cooldown = now - timedelta(minutes=settings.agent_anomaly_cooldown_minutes)
    for asset_id, predictions in by_asset.items():
        recent = (
            db.query(models.AgentRun.id)
            .filter(
                models.AgentRun.asset_id == asset_id,
                models.AgentRun.trigger == "drift",
                models.AgentRun.created_at >= cooldown,
            )
            .first()
        )
        if recent:
            continue
        nearest = min(predictions, key=lambda item: item["eta_hours"])
        queue_agent_run(
            db,
            asset_id=asset_id,
            trigger="drift",
            query=(
                f"Pré-alerte prédictive sur {nearest['sensor_label']}: "
                f"franchissement estimé dans {nearest['eta_hours']} heures "
                f"avec une confiance de {nearest['confidence']}."
            ),
        )
    return set(by_asset)


def _queue_due_reviews(db, now: datetime, abnormal_assets: set[int]) -> None:
    cutoff = now - timedelta(minutes=settings.agent_review_interval_minutes)
    assets = db.query(models.Asset).order_by(models.Asset.id).all()
    for asset in assets:
        if asset.id in abnormal_assets:
            continue
        recent = (
            db.query(models.AgentRun.id)
            .filter(
                models.AgentRun.asset_id == asset.id,
                models.AgentRun.trigger == "scheduled",
                models.AgentRun.created_at >= cutoff,
            )
            .first()
        )
        if not recent:
            queue_agent_run(db, asset_id=asset.id, trigger="scheduled")
