import json
import os
import time
from threading import Event

import paho.mqtt.client as mqtt

from app.config import settings
from app.database import SessionLocal
from app.models import Asset, IngestionSource, SensorReading


def main() -> int:
    with SessionLocal() as db:
        latest = (
            db.query(SensorReading)
            .order_by(SensorReading.timestamp.desc(), SensorReading.id.desc())
            .first()
        )
        if latest is None:
            print("MQTT smoke test requires at least one existing sensor reading.")
            return 1
        asset = db.get(Asset, latest.asset_id)
        source = (
            db.query(IngestionSource)
            .filter(IngestionSource.source_key == settings.mqtt_subscriber_id)
            .one_or_none()
        )
        before_received = source.messages_received if source else 0
        before_readings = db.query(SensorReading).count()
        payload = {
            "asset_id": latest.asset_id,
            "asset_code": asset.code,
            "sensor_type": latest.sensor_type,
            "value": latest.value,
            "unit": latest.unit,
            "timestamp": latest.timestamp.isoformat(),
            "source": "sanad-smoke-duplicate",
        }

    connected = Event()

    def on_connect(client, userdata, flags, reason_code, properties):
        if reason_code == 0:
            connected.set()

    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
        client_id=f"sanad-smoke-{os.getpid()}",
    )
    client.on_connect = on_connect
    client.username_pw_set(settings.mqtt_username, settings.mqtt_password)
    client.connect(
        settings.mqtt_broker_host,
        settings.mqtt_broker_port,
        keepalive=settings.mqtt_keepalive_seconds,
    )
    client.loop_start()
    try:
        if not connected.wait(5):
            print("MQTT smoke test could not connect to the broker.")
            return 1
        published = client.publish(
            f"sensors/{latest.asset_id}",
            json.dumps(payload),
            qos=1,
        )
        published.wait_for_publish(timeout=5)

        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            with SessionLocal() as db:
                source = (
                    db.query(IngestionSource)
                    .filter(
                        IngestionSource.source_key == settings.mqtt_subscriber_id
                    )
                    .one_or_none()
                )
                after_readings = db.query(SensorReading).count()
                if source and source.messages_received > before_received:
                    if after_readings != before_readings:
                        print("MQTT smoke test created a duplicate reading.")
                        return 1
                    print(
                        "MQTT smoke test passed: broker -> subscriber -> "
                        "idempotent database path."
                    )
                    return 0
            time.sleep(0.2)
        print("MQTT smoke message was not observed by the subscriber.")
        return 1
    finally:
        client.disconnect()
        client.loop_stop()


if __name__ == "__main__":
    raise SystemExit(main())
