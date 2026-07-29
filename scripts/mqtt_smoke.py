import paho.mqtt.client as mqtt
import time


def on_connect(client, userdata, flags, reason_code, properties):
    print(f"Connected: {reason_code}")
    client.subscribe("test/topic")

def on_message(client, userdata, msg):
    print(f"Received: {msg.payload.decode()}")

def main():
    client = mqtt.Client(
        callback_api_version=mqtt.CallbackAPIVersion.VERSION2,
    )
    client.on_connect = on_connect
    client.on_message = on_message
    client.connect("localhost", 1883)
    client.loop_start()
    time.sleep(1)
    client.publish("test/topic", "hello from host")
    time.sleep(2)
    client.disconnect()
    client.loop_stop()


if __name__ == "__main__":
    main()
