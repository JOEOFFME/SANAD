from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models
from app.database import Base
from clients.sanad import seed as sanad_seed


def test_seed_builds_complete_default_line_and_preserves_edits(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    monkeypatch.setattr(sanad_seed, "SessionLocal", factory)

    sanad_seed.seed()
    with factory.begin() as db:
        assert db.query(models.Asset).count() == 7
        assert db.query(models.SensorChannel).count() == 21
        assert db.query(models.AssetLayout).count() == 7
        assert db.query(models.TopologyEdge).count() == 7
        tremie = db.query(models.Asset).filter_by(code="TREMIE").one()
        tremie.layout.x = 777
        tremie.sensor_channels[0].normal_max = 9.5

    sanad_seed.seed()
    with factory() as db:
        assert db.query(models.Asset).count() == 7
        assert db.query(models.SensorChannel).count() == 21
        assert db.query(models.AssetLayout).count() == 7
        assert db.query(models.TopologyEdge).count() == 7
        tremie = db.query(models.Asset).filter_by(code="TREMIE").one()
        assert tremie.layout.x == 777
        assert tremie.sensor_channels[0].normal_max == 9.5

    engine.dispose()
