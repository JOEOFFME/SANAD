from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from app import models, schemas
from app.agents.engine import execute_agent_run, get_agent_status, queue_agent_run
from app.database import get_db


router = APIRouter(prefix="/agent", tags=["agent"])


@router.get("/status", response_model=schemas.AgentStatus)
def agent_status(db: Session = Depends(get_db)):
    return get_agent_status(db)


@router.get("/runs", response_model=list[schemas.AgentRunOut])
def list_agent_runs(
    asset_id: int | None = None,
    run_status: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
):
    query = db.query(models.AgentRun).options(selectinload(models.AgentRun.tool_calls))
    if asset_id is not None:
        query = query.filter(models.AgentRun.asset_id == asset_id)
    if run_status is not None:
        query = query.filter(models.AgentRun.status == run_status)
    return query.order_by(models.AgentRun.created_at.desc()).limit(limit).all()


@router.get("/runs/{run_id}", response_model=schemas.AgentRunOut)
def get_agent_run(run_id: int, db: Session = Depends(get_db)):
    run = (
        db.query(models.AgentRun)
        .options(selectinload(models.AgentRun.tool_calls))
        .filter(models.AgentRun.id == run_id)
        .first()
    )
    if run is None:
        raise HTTPException(status_code=404, detail="Analyse agent introuvable.")
    return run


@router.post(
    "/runs",
    response_model=schemas.AgentRunOut,
    status_code=status.HTTP_202_ACCEPTED,
)
def request_agent_run(
    payload: schemas.AgentRunRequest,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
):
    try:
        run = queue_agent_run(
            db,
            asset_id=payload.asset_id,
            trigger="manual",
            query=payload.query,
        )
    except LookupError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    db.commit()
    db.refresh(run)
    background_tasks.add_task(execute_agent_run, run.id)
    return run


@router.get("/memories", response_model=list[schemas.AgentMemoryOut])
def list_agent_memories(
    asset_id: int | None = None,
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
):
    query = db.query(models.AgentMemory)
    if asset_id is not None:
        query = query.filter(models.AgentMemory.asset_id == asset_id)
    return query.order_by(models.AgentMemory.updated_at.desc()).limit(limit).all()
