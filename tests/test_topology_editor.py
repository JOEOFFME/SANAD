from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import models
from app.database import Base
from app.services.topology_editor import serialize_edge, validate_edge


def test_topology_validation_marks_type_mismatch_and_cycles():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)

    with Session(engine) as db:
        conveyor = models.Asset(code="CONV", name="Convoyeur", asset_type="conveyor")
        crusher = models.Asset(code="CRUSH", name="Concasseur", asset_type="crusher")
        second_crusher = models.Asset(
            code="CRUSH_2",
            name="Concasseur secondaire",
            asset_type="crusher",
        )
        db.add_all([conveyor, crusher, second_crusher])
        db.flush()

        assert validate_edge(db, conveyor, crusher).compatible is True
        mismatch = validate_edge(db, crusher, second_crusher)
        assert mismatch.compatible is False
        assert mismatch.code == "incompatible_types"

        first_edge = models.TopologyEdge(
            from_asset_id=conveyor.id,
            to_asset_id=crusher.id,
            relation="feeds_into",
        )
        second_edge = models.TopologyEdge(
            from_asset_id=crusher.id,
            to_asset_id=conveyor.id,
            relation="feeds_into",
        )
        db.add_all([first_edge, second_edge])
        db.flush()

        serialized = serialize_edge(db, second_edge)
        assert serialized["compatible"] is False
        assert serialized["validation_code"] == "cycle_detected"
