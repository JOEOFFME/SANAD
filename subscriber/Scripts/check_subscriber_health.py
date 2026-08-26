import sys
import os
import time
import paho.mqtt.client as mqtt

BROKER_HOST = os.environ.get("MQTT_BROKER_HOST", "broker")
BROKER_PORT = int(os.environ.get("MQTT_BROKER_PORT", 1883))
MQTT_USER = os.environ.get("MQTT_USER")
MQTT_PASSWORD = os.environ.get("MQTT_PASSWORD")

connected = False

def on_connect(client, userdata, flags, reason_code, properties=None):
    global connected
    connected = (reason_code == 0)

def main():
    client = mqtt.Client(callback_api_version=mqtt.CallbackAPIVersion.VERSION2)
    if MQTT_USER and MQTT_PASSWORD:
        client.username_pw_set(MQTT_USER, MQTT_PASSWORD)
    client.on_connect = on_connect

    try:
        client.connect(BROKER_HOST, BROKER_PORT, keepalive=5)
        client.loop_start()
        time.sleep(2)
        client.loop_stop()
        client.disconnect()
    except Exception as e:
        print(f"Healthcheck failed: {e}")
        sys.exit(1)

    if connected:
        print("Healthcheck OK")
        sys.exit(0)
    else:
        print("Healthcheck failed: could not connect to broker")
        sys.exit(1)

if __name__ == "__main__":
    main()