import signal
import threading

from app.config import settings
from app.logging_config import setup_logging
from data.maintenance.purge_old_readings import purge_old_readings


log = setup_logging("retention-worker")


def run() -> None:
    stop_event = threading.Event()

    def stop(signum, frame):
        log.info("Stop signal %s received.", signum)
        stop_event.set()

    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)

    while not stop_event.is_set():
        try:
            purge_old_readings()
        except Exception:
            log.exception("Retention cycle failed.")
        stop_event.wait(settings.retention_run_interval_seconds)

    log.info("Retention worker stopped cleanly.")


if __name__ == "__main__":
    run()
