"""Idempotent Sanad Mining asset and topology seed."""

from sqlalchemy import select

from app.database import SessionLocal
from app.models import Asset, AssetLayout, SensorChannel, TopologyEdge
from app.twin.sensor_sim import DEFAULT_SENSOR_CHANNELS

ASSETS = {
    "TREMIE": ("Trémie tampon", "hopper", "hopper", 0.0, 275.0),
    "FEED_CONV": (
        "Convoyeur d'alimentation",
        "conveyor",
        "conveyor",
        285.0,
        275.0,
    ),
    "HP400": ("Concasseur HP400", "crusher", "cone_crusher", 570.0, 120.0),
    "HP300": ("Concasseur HP300", "crusher", "impact_crusher", 570.0, 430.0),
    "CRIBLE": ("Crible MF1861-2", "screen", "screen", 855.0, 275.0),
    "CONV_A": (
        "Convoyeur A (existant)",
        "conveyor",
        "conveyor",
        1140.0,
        120.0,
    ),
    "CONV_B": (
        "Convoyeur B (90ml, nouveau)",
        "conveyor",
        "conveyor",
        1140.0,
        430.0,
    ),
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
        created_assets = 0
        created_channels = 0
        created_layouts = 0
        for code, (name, asset_type, image_key, x, y) in ASSETS.items():
            asset = existing.get(code)
            if asset is None:
                asset = Asset(
                    code=code,
                    name=name,
                    asset_type=asset_type,
                    image_key=image_key,
                )
                db.add(asset)
                existing[code] = asset
                created_assets += 1
            else:
                asset.name = name
                asset.asset_type = asset_type
                if not asset.image_key:
                    asset.image_key = image_key
            db.flush()

            if not asset.sensor_channels:
                for sort_order, (sensor_key, definition) in enumerate(
                    DEFAULT_SENSOR_CHANNELS.items()
                ):
                    db.add(
                        SensorChannel(
                            asset_id=asset.id,
                            sensor_key=sensor_key,
                            sensor_type=definition["sensor_type"],
                            label=definition["label"],
                            unit=definition["unit"],
                            normal_min=definition["normal_min"],
                            normal_max=definition["normal_max"],
                            enabled=True,
                            sort_order=sort_order,
                        )
                    )
                    created_channels += 1
            if asset.layout is None:
                db.add(AssetLayout(asset_id=asset.id, x=x, y=y, visible=True))
                created_layouts += 1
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
        f"Seed synchronized: {len(ASSETS)} default assets "
        f"({created_assets} added), {created_channels} channels added, "
        f"{created_layouts} layouts added, {created_edges} edges added."
    )


if __name__ == "__main__":
    seed()
