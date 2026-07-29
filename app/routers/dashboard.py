import asyncio
import json
from contextlib import suppress

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.config import settings
from app.database import SessionLocal
from app.logging_config import setup_logging
from app.services.telemetry import build_live_payload
from app.services.auth import decode_access_token

log = setup_logging("dashboard")
router = APIRouter(tags=["dashboard"])


class ConnectionManager:
    def __init__(self) -> None:
        self.active: set[WebSocket] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self.active.add(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self.active.discard(websocket)

    async def broadcast(self, payload: str) -> None:
        if not self.active:
            return
        sockets = tuple(self.active)
        results = await asyncio.gather(
            *(socket.send_text(payload) for socket in sockets),
            return_exceptions=True,
        )
        for socket, result in zip(sockets, results):
            if isinstance(result, Exception):
                await self.disconnect(socket)


manager = ConnectionManager()
_poller_task: asyncio.Task | None = None


async def _poll_and_broadcast() -> None:
    while True:
        await asyncio.sleep(settings.telemetry_poll_interval)
        if not manager.active:
            continue
        db = SessionLocal()
        try:
            snapshot = await asyncio.to_thread(build_live_payload, db)
            if snapshot:
                await manager.broadcast(json.dumps(snapshot))
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Telemetry broadcast failed.")
        finally:
            db.close()


@router.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    global _poller_task
    if settings.auth_enabled:
        token = websocket.query_params.get("token", "")
        try:
            decode_access_token(token)
        except Exception:
            await websocket.close(code=1008, reason="Authentication required")
            return
    await manager.connect(websocket)
    if _poller_task is None or _poller_task.done():
        _poller_task = asyncio.create_task(_poll_and_broadcast())

    db = SessionLocal()
    try:
        history = await asyncio.to_thread(
            build_live_payload,
            db,
            include_history=True,
            history_points=settings.telemetry_history_points,
        )
        await websocket.send_text(json.dumps(history))
    except (WebSocketDisconnect, RuntimeError):
        await manager.disconnect(websocket)
        return
    except Exception:
        log.exception("Initial telemetry history failed.")
        with suppress(WebSocketDisconnect, RuntimeError):
            await websocket.send_text("[]")
    finally:
        db.close()

    try:
        while True:
            await websocket.receive_text()
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        await manager.disconnect(websocket)


async def stop_dashboard_poller() -> None:
    global _poller_task
    if _poller_task is not None:
        _poller_task.cancel()
        with suppress(asyncio.CancelledError):
            await _poller_task
        _poller_task = None
