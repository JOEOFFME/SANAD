from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from datetime import datetime, timezone
from app.database import Base

def utcnow():
    return datetime.now(timezone.utc)

class Asset(Base):
    __tablename__ = "assets"
    id = Column(Integer, primary_key=True)
    code = Column(String, nullable=False, unique=True, index=True)
    name = Column(String, nullable=False)
    asset_type = Column(String, nullable=False)
    image_key = Column(String(80), nullable=True)
    manual_ref = Column(String, nullable=True)

    readings = relationship("SensorReading", back_populates="asset", cascade="all, delete-orphan")
    sensor_channels = relationship(
        "SensorChannel",
        back_populates="asset",
        cascade="all, delete-orphan",
        order_by="SensorChannel.sort_order, SensorChannel.id",
    )
    incidents = relationship("Incident", back_populates="asset", cascade="all, delete-orphan")
    documents = relationship("AssetDocument", back_populates="asset", cascade="all, delete-orphan")
    confidence = relationship("NodeConfidence", back_populates="asset", cascade="all, delete-orphan")
    edges_from = relationship("TopologyEdge", foreign_keys="TopologyEdge.from_asset_id", back_populates="from_asset", cascade="all, delete-orphan")
    edges_to = relationship("TopologyEdge", foreign_keys="TopologyEdge.to_asset_id", back_populates="to_asset", cascade="all, delete-orphan")
    layout = relationship(
        "AssetLayout",
        back_populates="asset",
        cascade="all, delete-orphan",
        uselist=False,
    )
    agent_runs = relationship("AgentRun", back_populates="asset")
    agent_memories = relationship(
        "AgentMemory", back_populates="asset", cascade="all, delete-orphan"
    )


class AssetLifecycleEvent(Base):
    __tablename__ = "asset_lifecycle_events"

    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer,
        ForeignKey("assets.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    asset_code = Column(String(40), nullable=False, index=True)
    action = Column(String(20), nullable=False, index=True)
    reason = Column(Text, nullable=False)
    before_state = Column(JSON, nullable=False, default=dict)
    after_state = Column(JSON, nullable=False, default=dict)
    impact = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    __table_args__ = (
        Index("ix_asset_lifecycle_action_created", "action", "created_at"),
    )

class TopologyEdge(Base):
    __tablename__ = "topology_edges"
    id = Column(Integer, primary_key=True)
    from_asset_id = Column(
        Integer, ForeignKey("assets.id"), nullable=False, index=True
    )
    to_asset_id = Column(
        Integer, ForeignKey("assets.id"), nullable=False, index=True
    )
    relation = Column(String, nullable=False, default="feeds_into")

    from_asset = relationship("Asset", foreign_keys=[from_asset_id], back_populates="edges_from")
    to_asset = relationship("Asset", foreign_keys=[to_asset_id], back_populates="edges_to")

    __table_args__ = (
        UniqueConstraint(
            "from_asset_id",
            "to_asset_id",
            "relation",
            name="uq_topology_edge_relation",
        ),
    )


class SensorChannel(Base):
    __tablename__ = "sensor_channels"

    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer,
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sensor_key = Column(String(80), nullable=False)
    sensor_type = Column(String(40), nullable=False)
    label = Column(String(100), nullable=False)
    unit = Column(String(20), nullable=False)
    normal_min = Column(Float, nullable=False)
    normal_max = Column(Float, nullable=False)
    enabled = Column(Boolean, nullable=False, default=True)
    sort_order = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    asset = relationship("Asset", back_populates="sensor_channels")

    __table_args__ = (
        UniqueConstraint("asset_id", "sensor_key", name="uq_sensor_channel_key"),
        Index("ix_sensor_channels_asset_enabled", "asset_id", "enabled"),
    )


class SensorReading(Base):
    __tablename__ = "sensor_readings"
    id = Column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True)
    asset_id = Column(
        Integer, ForeignKey("assets.id"), nullable=False, index=True
    )
    sensor_type = Column(String, nullable=False, index=True)
    value = Column(Float, nullable=False)
    unit = Column(String, nullable=False)
    timestamp = Column(
        DateTime(timezone=True), nullable=False, default=utcnow, index=True
    )

    asset = relationship("Asset", back_populates="readings")

    __table_args__ = (
        Index(
            "ix_readings_asset_sensor_time",
            "asset_id",
            "sensor_type",
            "timestamp",
            unique=True,
        ),
    )


class IngestionSource(Base):
    __tablename__ = "ingestion_sources"

    id = Column(Integer, primary_key=True)
    source_key = Column(String(80), nullable=False, unique=True)
    protocol = Column(String(20), nullable=False, default="mqtt")
    status = Column(String(24), nullable=False, default="starting", index=True)
    broker_host = Column(String(255), nullable=True)
    topic = Column(String(255), nullable=True)
    connected_at = Column(DateTime(timezone=True), nullable=True)
    last_heartbeat_at = Column(DateTime(timezone=True), nullable=True, index=True)
    last_message_at = Column(DateTime(timezone=True), nullable=True)
    last_event_at = Column(DateTime(timezone=True), nullable=True)
    last_persisted_at = Column(DateTime(timezone=True), nullable=True)
    messages_received = Column(BigInteger, nullable=False, default=0)
    messages_persisted = Column(BigInteger, nullable=False, default=0)
    messages_rejected = Column(BigInteger, nullable=False, default=0)
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

class Incident(Base):
    __tablename__ = "incidents"
    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer, ForeignKey("assets.id"), nullable=False, index=True
    )
    symptom_text = Column(Text, nullable=False)
    diagnosis = Column(Text, nullable=True)
    fix_steps = Column(Text, nullable=True)
    risk_level = Column(String, nullable=False, default="medium")
    resolved = Column(Boolean, nullable=False, default=False)
    acknowledged = Column(Boolean, default=False, nullable=False)
    assigned_to = Column(String, nullable=True)
    operator_feedback = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    acknowledged_at = Column(DateTime(timezone=True), nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    asset = relationship("Asset", back_populates="incidents")
    agent_runs = relationship("AgentRun", back_populates="incident")

class NodeConfidence(Base):
    __tablename__ = "node_confidence"
    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer, ForeignKey("assets.id"), nullable=False, index=True
    )
    confidence_score = Column(Float, nullable=False, default=0.8)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    asset = relationship("Asset", back_populates="confidence")


class AssetDocument(Base):
    __tablename__ = "asset_documents"

    id = Column(Integer, primary_key=True)
    asset_id = Column(Integer, ForeignKey("assets.id"), nullable=False, index=True)
    title = Column(String, nullable=False)
    filename = Column(String, nullable=False)
    stored_name = Column(String, nullable=False, unique=True)
    media_type = Column(String, nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    checksum_sha256 = Column(String(64), nullable=False, index=True)
    status = Column(String, nullable=False, default="ready")
    extracted_text = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    indexed_at = Column(DateTime(timezone=True), nullable=True)

    asset = relationship("Asset", back_populates="documents")

    __table_args__ = (
        UniqueConstraint(
            "asset_id",
            "checksum_sha256",
            name="uq_asset_document_checksum",
        ),
    )


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    username = Column(String(80), nullable=False, unique=True, index=True)
    display_name = Column(String(160), nullable=False)
    role = Column(String(30), nullable=False, default="operator")
    password_hash = Column(String, nullable=False)
    active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    last_login_at = Column(DateTime(timezone=True), nullable=True)


class AssetLayout(Base):
    __tablename__ = "asset_layouts"

    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer,
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    x = Column(Float, nullable=False)
    y = Column(Float, nullable=False)
    visible = Column(Boolean, nullable=False, default=True)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    asset = relationship("Asset", back_populates="layout")

    __table_args__ = (
        UniqueConstraint("asset_id", name="uq_asset_layout_asset_id"),
    )


class AgentRun(Base):
    __tablename__ = "agent_runs"

    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer,
        ForeignKey("assets.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    incident_id = Column(
        Integer,
        ForeignKey("incidents.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    trigger = Column(String(30), nullable=False, index=True)
    status = Column(String(30), nullable=False, default="pending", index=True)
    severity = Column(String(20), nullable=False, default="unknown")
    query = Column(Text, nullable=True)
    summary = Column(Text, nullable=True)
    confidence = Column(Float, nullable=True)
    model_name = Column(String(120), nullable=True)
    evidence = Column(JSON, nullable=False, default=dict)
    error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)

    asset = relationship("Asset", back_populates="agent_runs")
    incident = relationship("Incident", back_populates="agent_runs")
    tool_calls = relationship(
        "AgentToolCall",
        back_populates="run",
        cascade="all, delete-orphan",
        order_by="AgentToolCall.id",
    )

    __table_args__ = (
        Index("ix_agent_runs_asset_created", "asset_id", "created_at"),
        Index("ix_agent_runs_status_created", "status", "created_at"),
    )


class AgentToolCall(Base):
    __tablename__ = "agent_tool_calls"

    id = Column(Integer, primary_key=True)
    run_id = Column(
        Integer,
        ForeignKey("agent_runs.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tool_name = Column(String(80), nullable=False, index=True)
    arguments = Column(JSON, nullable=False, default=dict)
    result = Column(JSON, nullable=False, default=dict)
    success = Column(Boolean, nullable=False, default=True)
    duration_ms = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)

    run = relationship("AgentRun", back_populates="tool_calls")


class AgentMemory(Base):
    __tablename__ = "agent_memories"

    id = Column(Integer, primary_key=True)
    asset_id = Column(
        Integer,
        ForeignKey("assets.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    source_run_id = Column(
        Integer,
        ForeignKey("agent_runs.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    category = Column(String(40), nullable=False, index=True)
    content = Column(Text, nullable=False)
    evidence = Column(JSON, nullable=False, default=dict)
    confidence = Column(Float, nullable=False, default=0.5)
    created_at = Column(DateTime(timezone=True), default=utcnow, nullable=False)
    updated_at = Column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow, nullable=False
    )

    asset = relationship("Asset", back_populates="agent_memories")
    source_run = relationship("AgentRun")

    __table_args__ = (
        Index("ix_agent_memories_asset_updated", "asset_id", "updated_at"),
    )
