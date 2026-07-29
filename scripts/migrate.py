"""Safely initialize or upgrade the SANAD PostgreSQL schema."""

from alembic import command
from alembic.config import Config
from sqlalchemy import inspect

from app.database import engine

BASELINE_REVISION = "0c487a38615c"


def main() -> None:
    config = Config("alembic.ini")
    tables = set(inspect(engine).get_table_names())

    if "assets" in tables and "alembic_version" not in tables:
        required = {
            "assets",
            "topology_edges",
            "sensor_readings",
            "incidents",
            "node_confidence",
        }
        missing = required - tables
        if missing:
            raise RuntimeError(
                "Database is partially initialized; missing tables: "
                + ", ".join(sorted(missing))
            )
        command.stamp(config, BASELINE_REVISION)
        print(f"Existing schema stamped at {BASELINE_REVISION}.")

    command.upgrade(config, "head")
    print("Database schema is up to date.")


if __name__ == "__main__":
    main()
