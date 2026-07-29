from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.auth import authenticate, create_access_token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config", response_model=schemas.AuthConfig)
def auth_config(request: Request):
    return schemas.AuthConfig(enabled=request.app.state.auth_enabled)


@router.post("/login", response_model=schemas.AuthResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = authenticate(db, payload.username, payload.password)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiants incorrects.",
        )
    token, expires_at = create_access_token(user)
    return schemas.AuthResponse(
        access_token=token, expires_at=expires_at, user=user
    )


@router.get("/me", response_model=schemas.UserOut)
def current_user(request: Request, db: Session = Depends(get_db)):
    identity = getattr(request.state, "user", None)
    if identity is None:
        raise HTTPException(status_code=401, detail="Authentication required.")
    user = db.get(models.User, identity["id"])
    if user is None:
        raise HTTPException(status_code=401, detail="User not found.")
    return user
