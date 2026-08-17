from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.services.auth import authenticate, create_access_token
from app.services.login_limiter import (
    record_failure,
    reset_failures,
    retry_after_seconds,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/config", response_model=schemas.AuthConfig)
def auth_config(request: Request):
    return schemas.AuthConfig(enabled=request.app.state.auth_enabled)


@router.post("/login", response_model=schemas.AuthResponse)
def login(
    payload: schemas.LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    login_key = _login_key(request, payload.username)
    retry_after = retry_after_seconds(login_key)
    if retry_after:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Trop de tentatives. Réessayez dans quelques minutes.",
            headers={"Retry-After": str(retry_after)},
        )
    user = authenticate(db, payload.username, payload.password)
    if user is None:
        retry_after = record_failure(login_key)
        if retry_after:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Trop de tentatives. Réessayez dans quelques minutes.",
                headers={"Retry-After": str(retry_after)},
            )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Identifiants incorrects.",
        )
    reset_failures(login_key)
    token, expires_at = create_access_token(user)
    response.headers["Cache-Control"] = "no-store"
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


def _login_key(request: Request, username: str) -> str:
    client_host = request.client.host if request.client else "unknown"
    return f"{client_host}:{username.strip().lower()}"
