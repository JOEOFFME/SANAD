import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from sqlalchemy.orm import selectinload

from app import models, schemas
from app.database import get_db
from app.services.documents import remove_document
from app.services.topology_editor import serialize_edge
from app.twin.topology import get_downstream, get_upstream, simulate_cascade_failure

router = APIRouter(prefix="/assets", tags=["assets"])
logger = logging.getLogger(__name__)

@router.get("", response_model=list[schemas.AssetOut])
def list_assets(db: Session = Depends(get_db)):
    return (
        db.query(models.Asset)
        .options(selectinload(models.Asset.sensor_channels))
        .order_by(models.Asset.id)
        .all()
    )


@router.post(
    "/bulk",
    response_model=schemas.AssetBulkCreateOut,
    status_code=status.HTTP_201_CREATED,
)
def create_assets(
    payload: schemas.AssetBulkCreateIn,
    db: Session = Depends(get_db),
):
    codes = _build_asset_codes(payload.base_code, payload.quantity)
    existing_codes = {
        code
        for (code,) in db.query(models.Asset.code)
        .filter(func.upper(models.Asset.code).in_(codes))
        .all()
    }
    if existing_codes:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Codes déjà utilisés: {', '.join(sorted(existing_codes))}",
        )

    created_ids: list[int] = []
    layouts: list[models.AssetLayout] = []
    try:
        for index, code in enumerate(codes):
            asset = models.Asset(
                code=code,
                name=(
                    payload.name
                    if payload.quantity == 1
                    else f"{payload.name} {index + 1:02d}"
                ),
                asset_type=payload.asset_type,
                image_key=payload.image_key,
                manual_ref=payload.manual_ref,
            )
            db.add(asset)
            db.flush()
            created_ids.append(asset.id)

            for channel in payload.sensor_channels:
                db.add(
                    models.SensorChannel(
                        asset_id=asset.id,
                        **channel.model_dump(),
                    )
                )

            layout = models.AssetLayout(
                asset_id=asset.id,
                x=payload.x + (index % 4) * 285,
                y=payload.y + (index // 4) * 295,
                visible=True,
            )
            db.add(layout)
            layouts.append(layout)
        db.commit()
    except Exception:
        db.rollback()
        raise

    assets = (
        db.query(models.Asset)
        .options(selectinload(models.Asset.sensor_channels))
        .filter(models.Asset.id.in_(created_ids))
        .order_by(models.Asset.id)
        .all()
    )
    for layout in layouts:
        db.refresh(layout)
    return {"assets": assets, "layouts": layouts}


@router.get("/topology", response_model=list[schemas.TopologyEdgeOut])
def list_topology(db: Session = Depends(get_db)):
    edges = db.query(models.TopologyEdge).order_by(models.TopologyEdge.id).all()
    return [serialize_edge(db, edge) for edge in edges]


@router.post(
    "/topology",
    response_model=schemas.TopologyEdgeOut,
    status_code=status.HTTP_201_CREATED,
)
def create_topology_edge(
    payload: schemas.TopologyEdgeIn,
    db: Session = Depends(get_db),
):
    source = _require_asset(db, payload.from_asset_id)
    target = _require_asset(db, payload.to_asset_id)
    duplicate = (
        db.query(models.TopologyEdge)
        .filter(
            models.TopologyEdge.from_asset_id == source.id,
            models.TopologyEdge.to_asset_id == target.id,
            models.TopologyEdge.relation == payload.relation,
        )
        .first()
    )
    if duplicate is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cette liaison existe déjà.",
        )
    edge = models.TopologyEdge(**payload.model_dump())
    db.add(edge)
    db.commit()
    db.refresh(edge)
    return serialize_edge(db, edge)


@router.delete("/topology/{edge_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_topology_edge(edge_id: int, db: Session = Depends(get_db)) -> Response:
    edge = db.get(models.TopologyEdge, edge_id)
    if edge is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Liaison introuvable.",
        )
    db.delete(edge)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/layout", response_model=list[schemas.AssetLayoutOut])
def get_asset_layout(db: Session = Depends(get_db)):
    return db.query(models.AssetLayout).order_by(models.AssetLayout.asset_id).all()


@router.put("/layout", response_model=list[schemas.AssetLayoutOut])
def save_asset_layout(
    payload: schemas.AssetLayoutUpdate,
    db: Session = Depends(get_db),
):
    asset_ids = [item.asset_id for item in payload.items]
    if len(asset_ids) != len(set(asset_ids)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Un actif ne peut apparaître qu'une fois dans la mise en page.",
        )
    known_ids = {
        row[0]
        for row in db.query(models.Asset.id).filter(models.Asset.id.in_(asset_ids)).all()
    }
    missing = sorted(set(asset_ids) - known_ids)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Actifs introuvables: {missing}",
        )

    now = datetime.now(timezone.utc)
    existing = {
        layout.asset_id: layout
        for layout in db.query(models.AssetLayout)
        .filter(models.AssetLayout.asset_id.in_(asset_ids))
        .all()
    }
    saved = []
    for item in payload.items:
        layout = existing.get(item.asset_id)
        if layout is None:
            layout = models.AssetLayout(asset_id=item.asset_id)
            db.add(layout)
        layout.x = item.x
        layout.y = item.y
        layout.visible = item.visible
        layout.updated_at = now
        saved.append(layout)
    db.commit()
    for layout in saved:
        db.refresh(layout)
    return sorted(saved, key=lambda item: item.asset_id)


@router.get(
    "/{asset_id}/deletion-impact",
    response_model=schemas.AssetDeletionImpact,
)
def get_asset_deletion_impact(
    asset_id: int,
    db: Session = Depends(get_db),
):
    asset = _require_asset(db, asset_id)
    return _deletion_impact(db, asset)


@router.get(
    "/{asset_id}/lifecycle",
    response_model=list[schemas.AssetLifecycleEventOut],
)
def list_asset_lifecycle(
    asset_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    asset = _require_asset(db, asset_id)
    return (
        db.query(models.AssetLifecycleEvent)
        .filter(
            or_(
                models.AssetLifecycleEvent.asset_id == asset.id,
                models.AssetLifecycleEvent.asset_code == asset.code,
            )
        )
        .order_by(models.AssetLifecycleEvent.created_at.desc())
        .limit(limit)
        .all()
    )


@router.get("/{asset_id}", response_model=schemas.AssetOut)
def get_asset(asset_id: int, db: Session = Depends(get_db)):
    return _require_asset_with_channels(db, asset_id)


@router.patch("/{asset_id}", response_model=schemas.AssetOut)
def update_asset(
    asset_id: int,
    payload: schemas.AssetUpdate,
    db: Session = Depends(get_db),
):
    asset = _require_asset_with_channels(db, asset_id)
    changes = payload.model_dump(exclude_unset=True, exclude={"sensor_channels"})
    if "code" in changes:
        duplicate = (
            db.query(models.Asset.id)
            .filter(
                func.upper(models.Asset.code) == changes["code"].upper(),
                models.Asset.id != asset.id,
            )
            .first()
        )
        if duplicate:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Le code {changes['code']} est déjà utilisé.",
            )
    for field, value in changes.items():
        setattr(asset, field, value)

    if payload.sensor_channels is not None:
        _replace_sensor_channels(db, asset, payload.sensor_channels)

    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    return _require_asset_with_channels(db, asset_id)


@router.post("/{asset_id}/replace", response_model=schemas.AssetReplacementOut)
def replace_asset(
    asset_id: int,
    payload: schemas.AssetReplacementIn,
    db: Session = Depends(get_db),
):
    asset = _require_asset_with_channels(db, asset_id)
    _ensure_unique_asset_code(db, payload.code, excluding_id=asset.id)
    replaced_at = datetime.now(timezone.utc)
    before_state = _asset_snapshot(asset)
    preserved = {
        "sensor_readings": _asset_count(db, models.SensorReading, asset.id),
        "incidents": _asset_count(db, models.Incident, asset.id),
        "documents": _asset_count(db, models.AssetDocument, asset.id),
        "topology_edges": db.query(func.count(models.TopologyEdge.id))
        .filter(
            or_(
                models.TopologyEdge.from_asset_id == asset.id,
                models.TopologyEdge.to_asset_id == asset.id,
            )
        )
        .scalar()
        or 0,
    }
    asset.code = payload.code
    asset.name = payload.name
    asset.asset_type = payload.asset_type
    asset.image_key = payload.image_key
    asset.manual_ref = payload.manual_ref
    _replace_sensor_channels(db, asset, payload.sensor_channels)
    event = models.AssetLifecycleEvent(
        asset_id=asset.id,
        asset_code=asset.code,
        action="replace",
        reason=payload.reason,
        before_state=before_state,
        after_state={
            "code": payload.code,
            "name": payload.name,
            "asset_type": payload.asset_type,
            "image_key": payload.image_key,
            "manual_ref": payload.manual_ref,
            "sensor_channels": [
                channel.model_dump() for channel in payload.sensor_channels
            ],
        },
        impact={"preserved": preserved},
        created_at=replaced_at,
    )
    db.add(event)
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(event)
    return {
        "asset": _require_asset_with_channels(db, asset_id),
        "event_id": event.id,
        "replaced_at": replaced_at,
        "preserved": preserved,
    }


@router.delete("/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_asset(
    asset_id: int,
    confirmation_code: str = Query(min_length=2, max_length=40),
    reason: str = Query(default="Suppression confirmée par un administrateur", min_length=3, max_length=500),
    db: Session = Depends(get_db),
) -> Response:
    asset = _require_asset(db, asset_id)
    if confirmation_code != asset.code:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Le code de confirmation ne correspond pas à l'actif.",
        )
    impact = _deletion_impact(db, asset)
    before_state = _asset_snapshot(_require_asset_with_channels(db, asset_id))
    stored_documents = [
        stored_name
        for (stored_name,) in (
            db.query(models.AssetDocument.stored_name)
            .filter(models.AssetDocument.asset_id == asset.id)
            .all()
        )
    ]
    incident_ids = [
        incident_id
        for (incident_id,) in (
            db.query(models.Incident.id)
            .filter(models.Incident.asset_id == asset.id)
            .all()
        )
    ]

    try:
        db.add(
            models.AssetLifecycleEvent(
                asset_id=None,
                asset_code=asset.code,
                action="delete",
                reason=reason,
                before_state=before_state,
                after_state={"deleted": True},
                impact=impact,
            )
        )
        db.query(models.AgentRun).filter(
            models.AgentRun.asset_id == asset.id
        ).update({models.AgentRun.asset_id: None}, synchronize_session=False)
        if incident_ids:
            db.query(models.AgentRun).filter(
                models.AgentRun.incident_id.in_(incident_ids)
            ).update({models.AgentRun.incident_id: None}, synchronize_session=False)

        db.query(models.TopologyEdge).filter(
            or_(
                models.TopologyEdge.from_asset_id == asset.id,
                models.TopologyEdge.to_asset_id == asset.id,
            )
        ).delete(synchronize_session=False)
        for model in (
            models.AgentMemory,
            models.AssetLayout,
            models.SensorChannel,
            models.SensorReading,
            models.NodeConfidence,
            models.AssetDocument,
            models.Incident,
        ):
            db.query(model).filter(model.asset_id == asset.id).delete(
                synchronize_session=False
            )
        db.query(models.Asset).filter(models.Asset.id == asset.id).delete(
            synchronize_session=False
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    for stored_name in stored_documents:
        try:
            remove_document(stored_name)
        except OSError:
            logger.warning(
                "Asset %s was deleted but document %s could not be removed.",
                asset_id,
                stored_name,
                exc_info=True,
            )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{asset_id}/downstream")
def downstream(
    asset_id: int,
    hops: int = Query(default=1, ge=1, le=10),
    db: Session = Depends(get_db),
):
    _require_asset(db, asset_id)
    return get_downstream(db, asset_id, hops)


@router.get("/{asset_id}/upstream")
def upstream(
    asset_id: int,
    hops: int = Query(default=1, ge=1, le=10),
    db: Session = Depends(get_db),
):
    _require_asset(db, asset_id)
    return get_upstream(db, asset_id, hops)


@router.get("/{asset_id}/cascade")
def cascade(asset_id: int, db: Session = Depends(get_db)):
    _require_asset(db, asset_id)
    return simulate_cascade_failure(db, asset_id)


def _require_asset(db: Session, asset_id: int) -> models.Asset:
    asset = db.get(models.Asset, asset_id)
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found."
        )
    return asset


def _require_asset_with_channels(db: Session, asset_id: int) -> models.Asset:
    asset = (
        db.query(models.Asset)
        .options(selectinload(models.Asset.sensor_channels))
        .filter(models.Asset.id == asset_id)
        .first()
    )
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Asset not found."
        )
    return asset


def _build_asset_codes(base_code: str, quantity: int) -> list[str]:
    normalized = base_code.strip().upper()
    if quantity == 1:
        return [normalized]
    return [f"{normalized}_{index:02d}" for index in range(1, quantity + 1)]


def _ensure_unique_asset_code(
    db: Session,
    code: str,
    *,
    excluding_id: int | None = None,
) -> None:
    query = db.query(models.Asset.id).filter(
        func.upper(models.Asset.code) == code.upper()
    )
    if excluding_id is not None:
        query = query.filter(models.Asset.id != excluding_id)
    if query.first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Le code {code} est déjà utilisé.",
        )


def _asset_snapshot(asset: models.Asset) -> dict:
    return {
        "code": asset.code,
        "name": asset.name,
        "asset_type": asset.asset_type,
        "image_key": asset.image_key,
        "manual_ref": asset.manual_ref,
        "sensor_channels": [
            {
                "sensor_key": channel.sensor_key,
                "sensor_type": channel.sensor_type,
                "label": channel.label,
                "unit": channel.unit,
                "normal_min": channel.normal_min,
                "normal_max": channel.normal_max,
                "enabled": channel.enabled,
                "sort_order": channel.sort_order,
            }
            for channel in asset.sensor_channels
        ],
    }


def _asset_count(db: Session, model, asset_id: int) -> int:
    return (
        db.query(func.count(model.id)).filter(model.asset_id == asset_id).scalar()
        or 0
    )


def _deletion_impact(db: Session, asset: models.Asset) -> dict:
    topology_edges = (
        db.query(func.count(models.TopologyEdge.id))
        .filter(
            or_(
                models.TopologyEdge.from_asset_id == asset.id,
                models.TopologyEdge.to_asset_id == asset.id,
            )
        )
        .scalar()
        or 0
    )
    return {
        "asset_id": asset.id,
        "asset_code": asset.code,
        "sensor_channels": _asset_count(db, models.SensorChannel, asset.id),
        "sensor_readings": _asset_count(db, models.SensorReading, asset.id),
        "incidents": _asset_count(db, models.Incident, asset.id),
        "documents": _asset_count(db, models.AssetDocument, asset.id),
        "agent_memories": _asset_count(db, models.AgentMemory, asset.id),
        "topology_edges": topology_edges,
        "agent_runs_preserved": _asset_count(db, models.AgentRun, asset.id),
    }


def _replace_sensor_channels(
    db: Session,
    asset: models.Asset,
    channels: list[schemas.SensorChannelIn],
) -> None:
    existing = {channel.sensor_key: channel for channel in asset.sensor_channels}
    requested_keys = {channel.sensor_key for channel in channels}
    for sensor_key, channel in existing.items():
        if sensor_key not in requested_keys:
            db.delete(channel)

    for item in channels:
        channel = existing.get(item.sensor_key)
        if channel is None:
            channel = models.SensorChannel(asset_id=asset.id)
            db.add(channel)
        for field, value in item.model_dump().items():
            setattr(channel, field, value)
