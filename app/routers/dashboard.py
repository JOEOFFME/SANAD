import asyncio
import json
from contextlib import suppress

from fastapi import APIRouter, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse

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
        self.streams: set[asyncio.Queue[str]] = set()
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self.active.add(websocket)

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            self.active.discard(websocket)

    async def subscribe(self) -> asyncio.Queue[str]:
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=1)
        async with self._lock:
            self.streams.add(queue)
        return queue

    async def unsubscribe(self, queue: asyncio.Queue[str]) -> None:
        async with self._lock:
            self.streams.discard(queue)

    @property
    def has_consumers(self) -> bool:
        return bool(self.active or self.streams)

    async def broadcast(self, payload: str) -> None:
        if not self.has_consumers:
            return
        sockets = tuple(self.active)
        results = await asyncio.gather(
            *(socket.send_text(payload) for socket in sockets),
            return_exceptions=True,
        )
        for socket, result in zip(sockets, results):
            if isinstance(result, Exception):
                await self.disconnect(socket)
        for queue in tuple(self.streams):
            if queue.full():
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            queue.put_nowait(payload)


manager = ConnectionManager()
_poller_task: asyncio.Task | None = None


async def _poll_and_broadcast() -> None:
    while True:
        await asyncio.sleep(settings.telemetry_poll_interval)
        if not manager.has_consumers:
            continue
        db = SessionLocal()
        try:
            snapshot = await asyncio.to_thread(build_live_payload, db)
            await manager.broadcast(json.dumps(snapshot))
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Telemetry broadcast failed.")
        finally:
            db.close()


@router.websocket("/ws/live")
async def websocket_live(websocket: WebSocket):
    if settings.auth_enabled:
        token = websocket.query_params.get("token", "")
        try:
            decode_access_token(token)
        except Exception:
            await websocket.close(code=1008, reason="Authentication required")
            return
    await manager.connect(websocket)
    _ensure_poller()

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


@router.get("/events/live", include_in_schema=False)
async def stream_live(request: Request):
    queue = await manager.subscribe()
    _ensure_poller()

    async def events():
        try:
            db = SessionLocal()
            try:
                history = await asyncio.to_thread(
                    build_live_payload,
                    db,
                    include_history=True,
                    history_points=settings.telemetry_history_points,
                )
            finally:
                db.close()
            yield _sse_event(json.dumps(history))

            while not await request.is_disconnected():
                try:
                    payload = await asyncio.wait_for(queue.get(), timeout=15)
                except TimeoutError:
                    yield ": keep-alive\n\n"
                else:
                    yield _sse_event(payload)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.exception("Telemetry event stream failed.")
        finally:
            await manager.unsubscribe(queue)

    return StreamingResponse(
        events(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def _sse_event(payload: str) -> str:
    return f"data: {payload}\n\n"


def _ensure_poller() -> None:
    global _poller_task
    if _poller_task is None or _poller_task.done():
        _poller_task = asyncio.create_task(_poll_and_broadcast())


async def stop_dashboard_poller() -> None:
    global _poller_task
    if _poller_task is not None:
        _poller_task.cancel()
        with suppress(asyncio.CancelledError):
            await _poller_task
        _poller_task = None
