import json, time
from datetime import datetime, timezone
import paho.mqtt.client as mqtt
from app.twin.sensor_sim import generate_reading, SENSOR_UNITS
from app.database import SessionLocal
from app.config import settings
from app.models import Asset

from app.logging_config import setup_logging
log = setup_logging("publisher")

SENSOR_TYPES = ["vibration", "temperature", "throughput"]

db = SessionLocal()
assets_db = db.query(Asset).all()
ASSETS = {a.code: (a.id, a.asset_type) for a in assets_db}
db.close()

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
    while True:
        for code, (asset_id, asset_type) in ASSETS.items():
            for sensor_type in SENSOR_TYPES:
                value = generate_reading(asset_type, sensor_type)
                payload = {
                    "asset_id": asset_id,
                    "asset_code": code,
                    "sensor_type": sensor_type,
                    "value": value,
                    "unit": SENSOR_UNITS[sensor_type],
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                client.publish(f"sensors/{asset_id}", json.dumps(payload), qos=1)
                log.info(f"Published: {code} / {sensor_type} = {value}")
        time.sleep(2)
except KeyboardInterrupt:
    log.info("Stopping publisher.")
    client.loop_stop()
    client.disconnect()
