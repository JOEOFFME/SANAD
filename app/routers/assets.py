from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from app.database import get_db
from app import models, schemas
from app.twin.topology import get_downstream, get_upstream, simulate_cascade_failure

router = APIRouter(prefix="/assets", tags=["assets"])

@router.get("/", response_model=list[schemas.AssetOut])
def list_assets(db: Session = Depends(get_db)):
    return db.query(models.Asset).order_by(models.Asset.id).all()


@router.get("/topology", response_model=list[schemas.TopologyEdgeOut])
def list_topology(db: Session = Depends(get_db)):
    return db.query(models.TopologyEdge).order_by(models.TopologyEdge.id).all()


@router.get("/{asset_id}", response_model=schemas.AssetOut)
def get_asset(asset_id: int, db: Session = Depends(get_db)):
    return _require_asset(db, asset_id)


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
