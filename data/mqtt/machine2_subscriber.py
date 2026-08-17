import json
import signal
import threading
from datetime import datetime, timedelta, timezone

import paho.mqtt.client as mqtt
from pydantic import ValidationError

from app.config import settings
from app.database import SessionLocal
from app.logging_config import setup_logging
from app.models import Asset, SensorReading
from app.schemas import SensorReadingIn
from app.services.ingestion import record_ingestion_state
from app.twin.sensor_sim import resolve_sensor_spec


log = setup_logging("subscriber")
RECONNECT_DELAY_SECONDS = 30


class RejectedMessage(ValueError):
    pass


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _record_status(**values) -> None:
    try:
        with SessionLocal.begin() as db:
            record_ingestion_state(db, **values)
    except Exception:
        log.exception("Unable to persist subscriber heartbeat.")


def _parse_payload(payload: bytes) -> tuple[dict, SensorReadingIn, datetime]:
    if len(payload) > settings.mqtt_max_payload_bytes:
        raise RejectedMessage(
            f"payload exceeds {settings.mqtt_max_payload_bytes} bytes"
        )
    try:
        raw = json.loads(payload.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RejectedMessage("payload is not valid UTF-8 JSON") from exc
    if not isinstance(raw, dict):
        raise RejectedMessage("payload root must be a JSON object")
    try:
        validated = SensorReadingIn(
            asset_id=raw["asset_id"],
            sensor_type=raw["sensor_type"],
            value=raw["value"],
            unit=raw["unit"],
        )
        sent_at = datetime.fromisoformat(str(raw["timestamp"]))
    except (ValidationError, KeyError, TypeError, ValueError) as exc:
        raise RejectedMessage(f"payload validation failed: {exc}") from exc
    if sent_at.tzinfo is None:
        sent_at = sent_at.replace(tzinfo=timezone.utc)
    sent_at = sent_at.astimezone(timezone.utc)
    if sent_at > _now() + timedelta(seconds=settings.mqtt_future_tolerance_seconds):
        raise RejectedMessage("payload timestamp is too far in the future")
    return raw, validated, sent_at


def _store_message(topic: str, payload: bytes) -> str:
    received_at = _now()
    try:
        raw, validated, sent_at = _parse_payload(payload)
        with SessionLocal.begin() as db:
            asset = None
            if raw.get("asset_code"):
                asset = db.query(Asset).filter_by(code=raw["asset_code"]).one_or_none()
            if asset is None:
                asset = db.get(Asset, validated.asset_id)
            if asset is None:
                raise RejectedMessage(
                    f"unknown asset code={raw.get('asset_code', '?')} id={validated.asset_id}"
                )

            topic_asset_id = topic.rsplit("/", 1)[-1]
            if topic_asset_id.isdigit() and int(topic_asset_id) != asset.id:
                raise RejectedMessage(
                    f"topic asset {topic_asset_id} does not match payload asset {asset.id}"
                )

            try:
                sensor_spec = resolve_sensor_spec(db, asset.id, validated.sensor_type)
            except KeyError as exc:
                raise RejectedMessage(
                    f"unconfigured channel {validated.sensor_type} for asset {asset.code}"
                ) from exc
            if validated.unit != sensor_spec["unit"]:
                raise RejectedMessage(
                    f"unit {validated.unit} does not match configured unit {sensor_spec['unit']}"
                )
            asset_code = asset.code
            canonical_unit = sensor_spec["unit"]

            duplicate = (
                db.query(SensorReading.id)
                .filter_by(
                    asset_id=asset.id,
                    sensor_type=validated.sensor_type,
                    timestamp=sent_at,
                )
                .first()
            )
            if duplicate:
                record_ingestion_state(
                    db,
                    status="connected",
                    last_message_at=received_at,
                    last_event_at=sent_at,
                    received_delta=1,
                    clear_error=True,
                )
                return "duplicate"

            db.add(
                SensorReading(
                    asset_id=asset.id,
                    sensor_type=validated.sensor_type,
                    value=validated.value,
                    unit=canonical_unit,
                    timestamp=sent_at,
                )
            )
            record_ingestion_state(
                db,
                status="connected",
                last_message_at=received_at,
                last_event_at=sent_at,
                last_persisted_at=received_at,
                received_delta=1,
                persisted_delta=1,
                clear_error=True,
            )
        latency_ms = (received_at - sent_at).total_seconds() * 1_000
        log.info(
            "Persisted %s / %s = %s %s | latency %.1f ms",
            raw.get("asset_code") or asset_code,
            validated.sensor_type,
            validated.value,
            canonical_unit,
            latency_ms,
        )
        return "persisted"
    except RejectedMessage as exc:
        _record_status(
            last_message_at=received_at,
            received_delta=1,
            rejected_delta=1,
            last_error=str(exc),
        )
        log.warning("Rejected message on %s: %s", topic, exc)
        return "rejected"
    except Exception as exc:
        _record_status(
            last_message_at=received_at,
            received_delta=1,
            rejected_delta=1,
            last_error=f"database write failed: {exc}",
        )
        log.exception("Failed to persist message on %s.", topic)
        return "failed"


def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code == 0:
        connected_at = _now()
        _record_status(
            status="connected",
            connected_at=connected_at,
            clear_error=True,
        )
        client.subscribe(settings.mqtt_topic, qos=1)
        log.info("Connected to broker and subscribed to %s.", settings.mqtt_topic)
    else:
        message = f"broker connection refused: {reason_code}"
        _record_status(status="error", last_error=message)
        log.error(message)


def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
    message = f"broker disconnected: {reason_code}"
    _record_status(status="disconnected", last_error=message)
    log.warning("%s; automatic reconnect remains enabled.", message)


def on_connect_fail(client, userdata):
    message = (
        f"broker {settings.mqtt_broker_host}:{settings.mqtt_broker_port} unreachable"
    )
    _record_status(status="error", last_error=message)
    log.warning("%s; retrying in the background.", message)


def on_message(client, userdata, message):
    _store_message(message.topic, message.payload)


def run() -> None:
    stop_event = threading.Event()

    def stop(signum, frame):
        log.info("Stop signal %s received.", signum)
        stop_event.set()

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)

    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=settings.mqtt_subscriber_id,
        clean_session=False,
        reconnect_on_failure=True,
    )
    client.on_connect = on_connect
    client.on_connect_fail = on_connect_fail
    client.on_disconnect = on_disconnect
    client.on_message = on_message
    client.username_pw_set(settings.mqtt_username, settings.mqtt_password)
    client.reconnect_delay_set(min_delay=1, max_delay=RECONNECT_DELAY_SECONDS)

    _record_status(status="connecting", clear_error=True)
    log.info(
        "Connecting to broker %s:%s as %s...",
        settings.mqtt_broker_host,
        settings.mqtt_broker_port,
        settings.mqtt_subscriber_id,
    )
    client.connect_async(
        settings.mqtt_broker_host,
        settings.mqtt_broker_port,
        keepalive=settings.mqtt_keepalive_seconds,
    )
    client.loop_start()

    try:
        while not stop_event.wait(settings.mqtt_heartbeat_interval_seconds):
            _record_status(
                status="connected" if client.is_connected() else "connecting"
            )
    finally:
        client.disconnect()
        client.loop_stop()
        _record_status(status="stopped")
        log.info("Subscriber stopped cleanly.")


if __name__ == "__main__":
    run()
