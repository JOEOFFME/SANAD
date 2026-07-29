"""Idempotent Sanad Mining asset and topology seed."""

from sqlalchemy import select

from app.database import SessionLocal
from app.models import Asset, TopologyEdge

ASSETS = {
    "TREMIE": ("Trémie tampon", "hopper"),
    "FEED_CONV": ("Convoyeur d'alimentation", "conveyor"),
    "HP400": ("Concasseur HP400", "crusher"),
    "HP300": ("Concasseur HP300", "crusher"),
    "CRIBLE": ("Crible MF1861-2", "screen"),
    "CONV_A": ("Convoyeur A (existant)", "conveyor"),
    "CONV_B": ("Convoyeur B (90ml, nouveau)", "conveyor"),
}

EDGES = [
    ("TREMIE", "FEED_CONV"),
    ("FEED_CONV", "HP400"),
    ("FEED_CONV", "HP300"),
    ("HP400", "CRIBLE"),
    ("HP300", "CRIBLE"),
    ("CRIBLE", "CONV_A"),
    ("CRIBLE", "CONV_B"),
]


def seed() -> None:
    with SessionLocal.begin() as db:
        existing = {
            asset.code: asset
            for asset in db.scalars(
                select(Asset).where(Asset.code.in_(ASSETS.keys()))
            )
        }
        for code, (name, asset_type) in ASSETS.items():
            asset = existing.get(code)
            if asset is None:
                asset = Asset(code=code, name=name, asset_type=asset_type)
                db.add(asset)
                existing[code] = asset
            else:
                asset.name = name
                asset.asset_type = asset_type
        db.flush()

        current_edges = {
            (edge.from_asset_id, edge.to_asset_id, edge.relation)
            for edge in db.scalars(select(TopologyEdge))
        }
        created_edges = 0
        for source_code, target_code in EDGES:
            edge_key = (
                existing[source_code].id,
                existing[target_code].id,
                "feeds_into",
            )
            if edge_key not in current_edges:
                db.add(
                    TopologyEdge(
                        from_asset_id=edge_key[0],
                        to_asset_id=edge_key[1],
                        relation=edge_key[2],
                    )
                )
                created_edges += 1

    print(
        f"Seed synchronized: {len(ASSETS)} assets, "
        f"{len(EDGES)} expected edges, {created_edges} edges added."
    )


if __name__ == "__main__":
    seed()
