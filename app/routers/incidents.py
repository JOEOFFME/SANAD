from datetime import datetime, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas
from app.agents.engine import execute_agent_run, queue_agent_run

router = APIRouter(prefix="/incidents", tags=["incidents"])

@router.post(
    "",
    response_model=schemas.IncidentOut,
    status_code=status.HTTP_201_CREATED,
)
def log_incident(
    payload: schemas.IncidentIn,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    if db.get(models.Asset, payload.asset_id) is None:
        raise HTTPException(status_code=404, detail="Asset not found.")
    incident = models.Incident(**payload.model_dump())
    db.add(incident)
    db.flush()
    run = queue_agent_run(
        db,
        asset_id=incident.asset_id,
        incident_id=incident.id,
        trigger="incident",
        query=incident.symptom_text,
    )
    db.commit()
    db.refresh(incident)
    background_tasks.add_task(execute_agent_run, run.id)
    return incident


@router.get("", response_model=list[schemas.IncidentOut])
def list_incidents(
    asset_id: int | None = None,
    resolved: bool | None = None,
    acknowledged: bool | None = None,
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
):
    query = db.query(models.Incident)
    if asset_id is not None:
        query = query.filter(models.Incident.asset_id == asset_id)
    if resolved is not None:
        query = query.filter(models.Incident.resolved == resolved)
    if acknowledged is not None:
        query = query.filter(models.Incident.acknowledged == acknowledged)
    return query.order_by(models.Incident.created_at.desc()).limit(limit).all()


@router.get("/{incident_id}", response_model=schemas.IncidentOut)
def get_incident(incident_id: int, db: Session = Depends(get_db)):
    return _require_incident(db, incident_id)


@router.patch("/{incident_id}", response_model=schemas.IncidentOut)
def update_incident(
    incident_id: int,
    payload: schemas.IncidentUpdate,
    db: Session = Depends(get_db),
):
    incident = _require_incident(db, incident_id)
    changes = payload.model_dump(exclude_unset=True)
    now = datetime.now(timezone.utc)

    if "acknowledged" in changes:
        incident.acknowledged_at = now if changes["acknowledged"] else None
    if "resolved" in changes:
        incident.resolved_at = now if changes["resolved"] else None
        if changes["resolved"]:
            changes.setdefault("acknowledged", True)
            incident.acknowledged_at = incident.acknowledged_at or now
    for field, value in changes.items():
        setattr(incident, field, value)
    incident.updated_at = now
    db.commit()
    db.refresh(incident)
    return incident


def _require_incident(db: Session, incident_id: int) -> models.Incident:
    incident = db.get(models.Incident, incident_id)
    if incident is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found."
        )
    return incident
