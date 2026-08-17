from dataclasses import dataclass

from sqlalchemy.orm import Session

from app import models


COMPATIBLE_TARGETS: dict[str, set[str]] = {
    "hopper": {"feeder", "conveyor"},
    "feeder": {"crusher", "screen", "conveyor"},
    "conveyor": {"conveyor", "crusher", "screen", "stacker", "silo", "separator"},
    "crusher": {"conveyor", "screen"},
    "screen": {"conveyor", "crusher", "stacker"},
    "stacker": {"silo", "conveyor"},
    "silo": {"feeder", "conveyor"},
    "separator": {"conveyor", "stacker"},
}


@dataclass(frozen=True)
class EdgeValidation:
    compatible: bool
    code: str | None = None
    message: str | None = None


def validate_edge(
    db: Session,
    source: models.Asset,
    target: models.Asset,
    *,
    relation: str = "feeds_into",
    ignore_edge_id: int | None = None,
) -> EdgeValidation:
    if source.id == target.id:
        return EdgeValidation(
            False,
            "self_loop",
            "Un équipement ne peut pas être relié à lui-même.",
        )
    if relation != "feeds_into":
        return EdgeValidation(
            False,
            "unsupported_relation",
            f"La relation « {relation} » n'est pas prise en charge par le procédé.",
        )

    expected = COMPATIBLE_TARGETS.get(source.asset_type, set())
    if target.asset_type not in expected:
        return EdgeValidation(
            False,
            "incompatible_types",
            f"{source.asset_type} → {target.asset_type} n'est pas une liaison matière compatible.",
        )

    if _path_exists(
        db,
        start_asset_id=target.id,
        searched_asset_id=source.id,
        ignore_edge_id=ignore_edge_id,
    ):
        return EdgeValidation(
            False,
            "cycle_detected",
            "Cette liaison crée une boucle dans le flux matière.",
        )

    return EdgeValidation(True)


def serialize_edge(db: Session, edge: models.TopologyEdge) -> dict:
    validation = validate_edge(
        db,
        edge.from_asset,
        edge.to_asset,
        relation=edge.relation,
        ignore_edge_id=edge.id,
    )
    return {
        "id": edge.id,
        "from_asset_id": edge.from_asset_id,
        "to_asset_id": edge.to_asset_id,
        "relation": edge.relation,
        "compatible": validation.compatible,
        "validation_code": validation.code,
        "validation_message": validation.message,
    }


def _path_exists(
    db: Session,
    *,
    start_asset_id: int,
    searched_asset_id: int,
    ignore_edge_id: int | None,
) -> bool:
    edges = db.query(models.TopologyEdge).all()
    adjacency: dict[int, set[int]] = {}
    for edge in edges:
        if edge.id == ignore_edge_id:
            continue
        adjacency.setdefault(edge.from_asset_id, set()).add(edge.to_asset_id)

    frontier = [start_asset_id]
    visited: set[int] = set()
    while frontier:
        current = frontier.pop()
        if current == searched_asset_id:
            return True
        if current in visited:
            continue
        visited.add(current)
        frontier.extend(adjacency.get(current, ()))
    return False
