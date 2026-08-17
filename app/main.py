from contextlib import asynccontextmanager
from time import perf_counter
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse

from app import models
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.logging_config import setup_logging
from app.agents.supervisor import start_agent_supervisor, stop_agent_supervisor
from app.routers import agent, analytics, assets, auth, dashboard, incidents, knowledge, sensors, system
from app.routers.dashboard import stop_dashboard_poller
from app.services.auth import decode_access_token

log = setup_logging("api")


@asynccontextmanager
async def lifespan(_: FastAPI):
    settings.document_storage_dir.mkdir(parents=True, exist_ok=True)
    if settings.auto_create_tables:
        Base.metadata.create_all(bind=engine)
    log.info(
        "%s %s starting in %s mode.",
        settings.app_name,
        settings.app_version,
        settings.app_environment,
    )
    await start_agent_supervisor()
    yield
    await stop_agent_supervisor()
    await stop_dashboard_poller()
    engine.dispose()
    log.info("API stopped.")


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Operational API for SANAD crushing-line supervision.",
    lifespan=lifespan,
)
app.state.auth_enabled = settings.auth_enabled

app.add_middleware(GZipMiddleware, minimum_size=1_000, compresslevel=5)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)


@app.middleware("http")
async def request_context(request: Request, call_next):
    started_at = perf_counter()
    request_id = request.headers.get("X-Request-ID", str(uuid4()))
    if (
        settings.auth_enabled
        and request.method != "OPTIONS"
        and not _is_public_path(request.url.path)
    ):
        authorization = request.headers.get("Authorization", "")
        if not authorization.startswith("Bearer "):
            return JSONResponse(
                status_code=401,
                content={"detail": "Authentication required.", "request_id": request_id},
                headers={"WWW-Authenticate": "Bearer"},
            )
        try:
            claims = decode_access_token(authorization.removeprefix("Bearer ").strip())
        except Exception:
            return JSONResponse(
                status_code=401,
                content={"detail": "Session expired or invalid.", "request_id": request_id},
                headers={"WWW-Authenticate": "Bearer"},
            )
        with SessionLocal() as db:
            user = db.get(models.User, int(claims["sub"]))
            if user is None or not user.active:
                return JSONResponse(
                    status_code=401,
                    content={"detail": "User account is inactive.", "request_id": request_id},
                )
            request.state.user = {
                "id": user.id,
                "username": user.username,
                "display_name": user.display_name,
                "role": user.role,
            }
            if not _role_can_write(user.role, request.method, request.url.path):
                return JSONResponse(
                    status_code=403,
                    content={"detail": "Insufficient permissions.", "request_id": request_id},
                )
    try:
        response = await call_next(request)
    except Exception:
        log.exception("Unhandled request error request_id=%s", request_id)
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error.", "request_id": request_id},
        )
    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Server-Timing"] = (
        f"app;dur={(perf_counter() - started_at) * 1_000:.2f}"
    )
    return response


app.include_router(system.router, prefix=settings.api_prefix)
app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(assets.router, prefix=settings.api_prefix)
app.include_router(incidents.router, prefix=settings.api_prefix)
app.include_router(sensors.router, prefix=settings.api_prefix)
app.include_router(knowledge.router, prefix=settings.api_prefix)
app.include_router(analytics.router, prefix=settings.api_prefix)
app.include_router(dashboard.router, prefix=settings.api_prefix)
app.include_router(agent.router, prefix=settings.api_prefix)


@app.get("/", include_in_schema=False)
def api_index():
    return {
        "service": settings.app_name,
        "version": settings.app_version,
        "documentation": "/docs",
        "health": f"{settings.api_prefix}/health",
    }


def _is_public_path(path: str) -> bool:
    return path in {
        "/",
        f"{settings.api_prefix}/health",
        f"{settings.api_prefix}/ready",
        f"{settings.api_prefix}/auth/config",
        f"{settings.api_prefix}/auth/login",
        "/openapi.json",
        "/docs",
        "/docs/oauth2-redirect",
        "/redoc",
    }


def _role_can_write(role: str, method: str, path: str) -> bool:
    if method in {"GET", "HEAD", "OPTIONS"} or role == "admin":
        return True
    if path.endswith("/knowledge/feedback"):
        return role in {"operator", "maintenance", "manager"}
    if path.startswith(f"{settings.api_prefix}/incidents"):
        if method == "POST":
            return role in {"operator", "maintenance"}
        return role == "maintenance"
    if path == f"{settings.api_prefix}/agent/runs" and method == "POST":
        return role in {"operator", "maintenance", "manager"}
    if "/knowledge/assets/" in path:
        return role == "maintenance"
    return False
