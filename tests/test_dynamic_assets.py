import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import models, schemas
from app.database import Base
from app.routers.assets import (
    create_assets,
    delete_asset,
    get_asset_deletion_impact,
    replace_asset,
    update_asset,
)
from app.twin.sensor_sim import configured_sensor_specs


@pytest.fixture()
def db():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def channel(sensor_key: str, sensor_type: str = "vibration"):
    return schemas.SensorChannelIn(
        sensor_key=sensor_key,
        sensor_type=sensor_type,
        label=sensor_key.replace("_", " ").title(),
        unit="mm/s" if sensor_type == "vibration" else "kW",
        normal_min=1,
        normal_max=10,
        enabled=True,
        sort_order=0,
    )


def test_bulk_create_persists_independent_assets_channels_and_layouts(db):
    result = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="CRUSH_NEW",
            name="Concasseur dynamique",
            asset_type="crusher",
            image_key="jaw_crusher",
            quantity=3,
            x=100,
            y=200,
            sensor_channels=[channel("vibration"), channel("motor_power", "power")],
        ),
        db,
    )

    assert [asset.code for asset in result["assets"]] == [
        "CRUSH_NEW_01",
        "CRUSH_NEW_02",
        "CRUSH_NEW_03",
    ]
    assert [layout.x for layout in result["layouts"]] == [100, 385, 670]
    assert all(len(asset.sensor_channels) == 2 for asset in result["assets"])
    assert db.query(models.Asset).count() == 3


def test_update_reconciles_channels_without_touching_asset_identity(db):
    created = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="SCREEN_NEW",
            name="Crible dynamique",
            asset_type="screen",
            image_key="screen",
            sensor_channels=[channel("vibration"), channel("motor_power", "power")],
        ),
        db,
    )["assets"][0]

    updated = update_asset(
        created.id,
        schemas.AssetUpdate(
            name="Crible révisé",
            sensor_channels=[
                channel("motor_power", "power"),
                schemas.SensorChannelIn(
                    sensor_key="deck_temperature",
                    sensor_type="temperature",
                    label="Température table",
                    unit="C",
                    normal_min=25,
                    normal_max=80,
                    enabled=True,
                    sort_order=1,
                ),
            ],
        ),
        db,
    )

    assert updated.code == "SCREEN_NEW"
    assert updated.name == "Crible révisé"
    assert [item.sensor_key for item in updated.sensor_channels] == [
        "motor_power",
        "deck_temperature",
    ]


def test_sensor_configuration_rejects_invalid_ranges_and_duplicate_keys():
    with pytest.raises(ValidationError):
        schemas.SensorChannelIn(
            sensor_key="invalid_range",
            sensor_type="vibration",
            label="Invalid range",
            unit="mm/s",
            normal_min=10,
            normal_max=1,
        )

    with pytest.raises(ValidationError, match="sensor keys must be unique"):
        schemas.AssetBulkCreateIn(
            base_code="DUPLICATE",
            name="Configuration invalide",
            asset_type="crusher",
            sensor_channels=[channel("vibration"), channel("vibration")],
        )


def test_disabled_configuration_does_not_restore_legacy_default_channels(db):
    asset = models.Asset(code="NO_CHANNEL", name="Sans canal", asset_type="crusher")
    db.add(asset)
    db.flush()
    disabled = models.SensorChannel(
        asset_id=asset.id,
        sensor_key="vibration",
        sensor_type="vibration",
        label="Vibration",
        unit="mm/s",
        normal_min=2,
        normal_max=6,
        enabled=False,
        sort_order=0,
    )
    db.add(disabled)
    db.commit()

    assert configured_sensor_specs(db, asset.id) == []


def test_delete_asset_removes_dependencies_and_preserves_agent_audit(db):
    source = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="DELETE_ME",
            name="Actif supprimable",
            asset_type="crusher",
            sensor_channels=[channel("vibration")],
        ),
        db,
    )["assets"][0]
    target = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="KEEP_ME",
            name="Actif conservé",
            asset_type="conveyor",
            sensor_channels=[channel("motor_power", "power")],
        ),
        db,
    )["assets"][0]
    incident = models.Incident(
        asset_id=source.id,
        symptom_text="Incident lié à l'actif supprimé",
    )
    db.add(incident)
    db.flush()
    run = models.AgentRun(
        asset_id=source.id,
        incident_id=incident.id,
        trigger="incident",
        status="completed",
        severity="warning",
    )
    db.add(run)
    db.flush()
    db.add_all(
        [
            models.TopologyEdge(
                from_asset_id=source.id,
                to_asset_id=target.id,
                relation="feeds_into",
            ),
            models.SensorReading(
                asset_id=source.id,
                sensor_type="vibration",
                value=4.2,
                unit="mm/s",
            ),
            models.NodeConfidence(asset_id=source.id, confidence_score=0.9),
            models.AssetDocument(
                asset_id=source.id,
                title="Manuel",
                filename="manuel.txt",
                stored_name="missing-delete-test-document.txt",
                media_type="text/plain",
                size_bytes=12,
                checksum_sha256="a" * 64,
                status="ready",
            ),
            models.AgentMemory(
                asset_id=source.id,
                source_run_id=run.id,
                category="incident_analysis",
                content="Mémoire historique",
                evidence={},
                confidence=0.8,
            ),
        ]
    )
    db.commit()
    source_id = source.id
    target_id = target.id
    incident_id = incident.id
    run_id = run.id

    impact = get_asset_deletion_impact(source_id, db)
    response = delete_asset(
        source_id,
        confirmation_code="DELETE_ME",
        reason="Actif de test retiré",
        db=db,
    )

    assert response.status_code == 204
    assert db.get(models.Asset, source_id) is None
    assert db.get(models.Asset, target_id) is not None
    assert db.query(models.TopologyEdge).count() == 0
    assert db.query(models.SensorReading).filter_by(asset_id=source_id).count() == 0
    assert db.query(models.SensorChannel).filter_by(asset_id=source_id).count() == 0
    assert db.query(models.AssetLayout).filter_by(asset_id=source_id).count() == 0
    assert db.query(models.Incident).filter_by(id=incident_id).count() == 0
    assert db.query(models.AssetDocument).filter_by(asset_id=source_id).count() == 0
    assert db.query(models.AgentMemory).filter_by(asset_id=source_id).count() == 0
    preserved_run = db.get(models.AgentRun, run_id)
    assert preserved_run is not None
    assert preserved_run.asset_id is None
    assert preserved_run.incident_id is None
    assert impact["sensor_readings"] == 1
    assert impact["topology_edges"] == 1
    event = db.query(models.AssetLifecycleEvent).one()
    assert event.action == "delete"
    assert event.asset_code == "DELETE_ME"
    assert event.before_state["sensor_channels"][0]["sensor_key"] == "vibration"


def test_replace_asset_preserves_history_topology_and_records_audit(db):
    source = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="OLD_CRUSHER",
            name="Ancien concasseur",
            asset_type="crusher",
            image_key="jaw_crusher",
            sensor_channels=[channel("vibration")],
        ),
        db,
    )["assets"][0]
    target = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="DOWNSTREAM",
            name="Convoyeur aval",
            asset_type="conveyor",
            sensor_channels=[channel("motor_power", "power")],
        ),
        db,
    )["assets"][0]
    db.add_all(
        [
            models.TopologyEdge(
                from_asset_id=source.id,
                to_asset_id=target.id,
                relation="feeds_into",
            ),
            models.SensorReading(
                asset_id=source.id,
                sensor_type="vibration",
                value=4.2,
                unit="mm/s",
            ),
            models.Incident(
                asset_id=source.id,
                symptom_text="Incident historique conservé",
            ),
        ]
    )
    db.commit()

    result = replace_asset(
        source.id,
        schemas.AssetReplacementIn(
            code="NEW_CRUSHER",
            name="Nouveau concasseur",
            asset_type="crusher",
            image_key="gyratory_crusher",
            manual_ref="NEW-MANUAL-01",
            sensor_channels=[
                schemas.SensorChannelIn(
                    sensor_key="bearing_temperature",
                    sensor_type="temperature",
                    label="Température palier",
                    unit="C",
                    normal_min=20,
                    normal_max=75,
                )
            ],
            reason="Remplacement mécanique planifié",
        ),
        db,
    )

    assert result["asset"].id == source.id
    assert result["asset"].code == "NEW_CRUSHER"
    assert [item.sensor_key for item in result["asset"].sensor_channels] == [
        "bearing_temperature"
    ]
    assert db.query(models.SensorReading).filter_by(asset_id=source.id).count() == 1
    assert db.query(models.Incident).filter_by(asset_id=source.id).count() == 1
    assert db.query(models.TopologyEdge).filter_by(from_asset_id=source.id).count() == 1
    assert db.query(models.AssetLayout).filter_by(asset_id=source.id).count() == 1
    event = db.get(models.AssetLifecycleEvent, result["event_id"])
    assert event is not None
    assert event.action == "replace"
    assert event.before_state["code"] == "OLD_CRUSHER"
    assert event.after_state["code"] == "NEW_CRUSHER"
    assert result["preserved"] == {
        "sensor_readings": 1,
        "incidents": 1,
        "documents": 0,
        "topology_edges": 1,
    }


def test_delete_asset_requires_exact_confirmation_code(db):
    asset = create_assets(
        schemas.AssetBulkCreateIn(
            base_code="PROTECTED",
            name="Actif protégé",
            asset_type="crusher",
            sensor_channels=[channel("vibration")],
        ),
        db,
    )["assets"][0]

    with pytest.raises(HTTPException) as exc_info:
        delete_asset(
            asset.id,
            confirmation_code="WRONG",
            reason="Tentative invalide",
            db=db,
        )

    assert exc_info.value.status_code == 409
    assert db.get(models.Asset, asset.id) is not None


def test_delete_asset_returns_not_found_for_unknown_id(db):
    with pytest.raises(HTTPException) as exc_info:
        delete_asset(999, confirmation_code="UNKNOWN", db=db)

    assert exc_info.value.status_code == 404
