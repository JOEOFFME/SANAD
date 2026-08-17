import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.database import SessionLocal
from app.services.ingestion import ingestion_health


def main() -> int:
    try:
        with SessionLocal() as db:
            health = ingestion_health(db)
    except Exception as exc:
        print(f"subscriber health query failed: {exc}", file=sys.stderr)
        return 1

    if health["state"] != "connected":
        print(
            f"subscriber is {health['state']} (process status={health['status']})",
            file=sys.stderr,
        )
        return 1
    print(
        "subscriber connected; "
        f"received={health['messages_received']} "
        f"persisted={health['messages_persisted']} "
        f"rejected={health['messages_rejected']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
