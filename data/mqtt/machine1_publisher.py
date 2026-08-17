import json, time
from datetime import datetime, timezone
import paho.mqtt.client as mqtt
from sqlalchemy.orm import selectinload

from app.twin.sensor_sim import configured_sensor_specs, generate_reading
from app.database import SessionLocal
from app.config import settings
from app.models import Asset

from app.logging_config import setup_logging
log = setup_logging("publisher")

CONFIG_REFRESH_SECONDS = 30


def load_assets():
    with SessionLocal() as db:
        assets_db = db.query(Asset).options(selectinload(Asset.sensor_channels)).all()
        return {
            asset.code: {
                "id": asset.id,
                "asset_type": asset.asset_type,
                "sensors": configured_sensor_specs(db, asset.id),
            }
            for asset in assets_db
        }


ASSETS = load_assets()

if not ASSETS:
    raise RuntimeError("Aucun asset en DB — lance seed.py d'abord")

log.info(f"Assets chargés: {list(ASSETS.keys())}")

def on_connect(client, userdata, flags, reason_code, properties):
    if reason_code == 0:
        log.info("Connected to broker.")
    else:
        log.error(f"Connection failed, reason={reason_code}")

def on_disconnect(client, userdata, disconnect_flags, reason_code, properties):
    log.warning(
        f"Disconnected (reason={reason_code}) — paho will auto-reconnect."
    )


def on_connect_fail(client, userdata):
    log.warning(
        "Broker %s:%s is unreachable; retrying.",
        settings.mqtt_broker_host,
        settings.mqtt_broker_port,
    )


client = mqtt.Client(
    callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
    reconnect_on_failure=True,
)
client.on_connect = on_connect
client.on_connect_fail = on_connect_fail
client.on_disconnect = on_disconnect

log.info("Connecting to broker...")
client.username_pw_set(settings.mqtt_username, settings.mqtt_password)
client.connect_async(settings.mqtt_broker_host, settings.mqtt_broker_port)
client.loop_start()

try:
    last_config_refresh = time.monotonic()
    while True:
        if time.monotonic() - last_config_refresh >= CONFIG_REFRESH_SECONDS:
            ASSETS = load_assets()
            last_config_refresh = time.monotonic()
            log.info("Asset and sensor configuration refreshed.")
        for code, asset in ASSETS.items():
            for sensor in asset["sensors"]:
                sensor_type = sensor["sensor_key"]
                value = generate_reading(
                    asset["asset_type"],
                    sensor_type,
                    normal_range=(sensor["normal_min"], sensor["normal_max"]),
                )
                payload = {
                    "asset_id": asset["id"],
                    "asset_code": code,
                    "sensor_type": sensor_type,
                    "value": value,
                    "unit": sensor["unit"],
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                client.publish(f"sensors/{asset['id']}", json.dumps(payload), qos=1)
                log.info(f"Published: {code} / {sensor_type} = {value}")
        time.sleep(2)
except KeyboardInterrupt:
    log.info("Stopping publisher.")
    client.loop_stop()
    client.disconnect()
