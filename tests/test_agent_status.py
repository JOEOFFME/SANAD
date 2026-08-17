from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.agents.engine import get_agent_status
from app.agents.supervisor import _acquire_cycle_lock
from app.database import Base


def test_agent_attention_counts_latest_state_per_asset():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    now = datetime.now(timezone.utc)
    with factory.begin() as db:
        first = models.Asset(code="A", name="A", asset_type="crusher")
        second = models.Asset(code="B", name="B", asset_type="screen")
        db.add_all([first, second])
        db.flush()
        db.add_all(
            [
                models.AgentRun(
                    asset_id=first.id,
                    trigger="anomaly",
                    status="completed",
                    severity="warning",
                    created_at=now - timedelta(minutes=20),
                ),
                models.AgentRun(
                    asset_id=first.id,
                    trigger="manual",
                    status="completed",
                    severity="normal",
                    created_at=now - timedelta(minutes=10),
                ),
                models.AgentRun(
                    asset_id=second.id,
                    trigger="anomaly",
                    status="completed",
                    severity="critical",
                    created_at=now - timedelta(minutes=5),
                ),
            ]
        )

    with factory() as db:
        status = get_agent_status(db)
        assert status["attention_runs"] == 1
        assert _acquire_cycle_lock(db) is True

    engine.dispose()
