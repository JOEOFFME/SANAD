from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from datetime import datetime
from typing import Literal, Optional


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PlatformDatabaseStatus(BaseModel):
    state: Literal["ok", "error"]
    latency_ms: float


class PlatformIngestionStatus(BaseModel):
    state: Literal[
        "unknown", "connecting", "connected", "disconnected", "stale"
    ]
    source_key: str
    status: str
    broker: str
    topic: str
    heartbeat_age_seconds: Optional[float] = None
    last_heartbeat_at: Optional[datetime] = None
    last_message_at: Optional[datetime] = None
    last_event_at: Optional[datetime] = None
    last_persisted_at: Optional[datetime] = None
    messages_received: int
    messages_persisted: int
    messages_rejected: int
    last_error: Optional[str] = None


class PlatformTelemetryStatus(BaseModel):
    state: Literal["fresh", "stale", "empty"]
    last_reading_at: Optional[datetime] = None
    age_seconds: Optional[float] = None
    silent_after_seconds: int


class PlatformAgentStatus(BaseModel):
    state: Literal["active", "limited", "disabled"]
    supervisor_enabled: bool
    model_configured: bool
    model_name: Optional[str] = None
    last_run_at: Optional[datetime] = None
    last_run_status: Optional[str] = None


class PlatformStatus(BaseModel):
    state: Literal["operational", "degraded", "unavailable"]
    checked_at: datetime
    api_started_at: datetime
    uptime_seconds: int
    database: PlatformDatabaseStatus
    ingestion: PlatformIngestionStatus
    telemetry: PlatformTelemetryStatus
    agent: PlatformAgentStatus
    asset_count: int
    enabled_channel_count: int
    open_incident_count: int
    ready_document_count: int

# ── Asset and sensor configuration ──────────────────────────────────────────
class SensorChannelIn(BaseModel):
    sensor_key: str = Field(
        min_length=2, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    sensor_type: str = Field(
        min_length=2, max_length=40, pattern=r"^[a-z0-9_]+$"
    )
    label: str = Field(min_length=2, max_length=100)
    unit: str = Field(min_length=1, max_length=20)
    normal_min: float
    normal_max: float
    enabled: bool = True
    sort_order: int = Field(default=0, ge=0, le=1000)

    @field_validator("sensor_key", "sensor_type")
    @classmethod
    def normalize_sensor_key(cls, value: str) -> str:
        return value.strip().lower()

    @model_validator(mode="after")
    def validate_range(self):
        if self.normal_max <= self.normal_min:
            raise ValueError("normal_max must be greater than normal_min")
        return self


class SensorChannelOut(ApiModel):
    id: int
    asset_id: int
    sensor_key: str
    sensor_type: str
    label: str
    unit: str
    normal_min: float
    normal_max: float
    enabled: bool
    sort_order: int
    created_at: datetime
    updated_at: datetime


class AssetOut(ApiModel):
    id: int
    code: str
    name: str
    asset_type: str
    image_key: Optional[str] = None
    manual_ref: Optional[str] = None
    sensor_channels: list[SensorChannelOut] = Field(default_factory=list)


class AssetIn(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9_-]+$")
    name: str = Field(min_length=2, max_length=160)
    asset_type: str = Field(
        min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$"
    )
    image_key: Optional[str] = Field(
        default=None, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    manual_ref: Optional[str] = Field(default=None, max_length=255)


class AssetBulkCreateIn(BaseModel):
    base_code: str = Field(
        min_length=2, max_length=36, pattern=r"^[A-Z0-9_-]+$"
    )
    name: str = Field(min_length=2, max_length=150)
    asset_type: str = Field(
        min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$"
    )
    image_key: Optional[str] = Field(
        default=None, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    manual_ref: Optional[str] = Field(default=None, max_length=255)
    quantity: int = Field(default=1, ge=1, le=50)
    x: float = Field(default=120, ge=-10000, le=10000)
    y: float = Field(default=180, ge=-10000, le=10000)
    sensor_channels: list[SensorChannelIn] = Field(min_length=1, max_length=30)

    @field_validator("sensor_channels")
    @classmethod
    def unique_sensor_keys(
        cls, value: list[SensorChannelIn]
    ) -> list[SensorChannelIn]:
        keys = [channel.sensor_key for channel in value]
        if len(keys) != len(set(keys)):
            raise ValueError("sensor keys must be unique")
        return value


class AssetUpdate(BaseModel):
    code: Optional[str] = Field(
        default=None, min_length=2, max_length=40, pattern=r"^[A-Z0-9_-]+$"
    )
    name: Optional[str] = Field(default=None, min_length=2, max_length=160)
    asset_type: Optional[str] = Field(
        default=None, min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$"
    )
    image_key: Optional[str] = Field(
        default=None, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    manual_ref: Optional[str] = Field(default=None, max_length=255)
    sensor_channels: Optional[list[SensorChannelIn]] = Field(
        default=None, min_length=1, max_length=30
    )

    @field_validator("sensor_channels")
    @classmethod
    def unique_update_sensor_keys(
        cls, value: Optional[list[SensorChannelIn]]
    ) -> Optional[list[SensorChannelIn]]:
        if value is None:
            return value
        keys = [channel.sensor_key for channel in value]
        if len(keys) != len(set(keys)):
            raise ValueError("sensor keys must be unique")
        return value


class AssetBulkCreateOut(BaseModel):
    assets: list[AssetOut]
    layouts: list["AssetLayoutOut"]


class AssetReplacementIn(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9_-]+$")
    name: str = Field(min_length=2, max_length=160)
    asset_type: str = Field(
        min_length=2, max_length=60, pattern=r"^[a-z0-9_]+$"
    )
    image_key: Optional[str] = Field(
        default=None, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    manual_ref: Optional[str] = Field(default=None, max_length=255)
    sensor_channels: list[SensorChannelIn] = Field(min_length=1, max_length=30)
    reason: str = Field(min_length=3, max_length=500)

    @field_validator("sensor_channels")
    @classmethod
    def unique_replacement_sensor_keys(
        cls, value: list[SensorChannelIn]
    ) -> list[SensorChannelIn]:
        keys = [channel.sensor_key for channel in value]
        if len(keys) != len(set(keys)):
            raise ValueError("sensor keys must be unique")
        return value


class AssetReplacementOut(BaseModel):
    asset: AssetOut
    event_id: int
    replaced_at: datetime
    preserved: dict[str, int]


class AssetDeletionImpact(BaseModel):
    asset_id: int
    asset_code: str
    sensor_channels: int
    sensor_readings: int
    incidents: int
    documents: int
    agent_memories: int
    topology_edges: int
    agent_runs_preserved: int


class AssetLifecycleEventOut(ApiModel):
    id: int
    asset_id: Optional[int] = None
    asset_code: str
    action: Literal["replace", "delete"]
    reason: str
    before_state: dict[str, object]
    after_state: dict[str, object]
    impact: dict[str, object]
    created_at: datetime

# ── SensorReading ────────────────────────────────────────────────────────────
class SensorReadingIn(BaseModel):
    asset_id: int = Field(gt=0)
    sensor_type: str = Field(
        min_length=2, max_length=80, pattern=r"^[a-z0-9_]+$"
    )
    value: float = Field(allow_inf_nan=False)
    unit: str = Field(min_length=1, max_length=20)

class SensorReadingOut(ApiModel):
    id: int
    asset_id: int
    sensor_type: str
    value: float
    unit: str
    timestamp: datetime

# ── TopologyEdge ─────────────────────────────────────────────────────────────
class TopologyEdgeIn(BaseModel):
    from_asset_id: int = Field(gt=0)
    to_asset_id: int = Field(gt=0)
    relation: str = Field(default="feeds_into", min_length=2, max_length=60)

class TopologyEdgeOut(ApiModel):
    id: int
    from_asset_id: int
    to_asset_id: int
    relation: str
    compatible: bool = True
    validation_code: Optional[str] = None
    validation_message: Optional[str] = None


class AssetLayoutIn(BaseModel):
    asset_id: int = Field(gt=0)
    x: float = Field(ge=-10000, le=10000)
    y: float = Field(ge=-10000, le=10000)
    visible: bool = True


class AssetLayoutOut(ApiModel):
    id: int
    asset_id: int
    x: float
    y: float
    visible: bool
    updated_at: datetime


class AssetLayoutUpdate(BaseModel):
    items: list[AssetLayoutIn] = Field(min_length=1, max_length=500)

# ── Incident ─────────────────────────────────────────────────────────────────
class IncidentIn(BaseModel):
    asset_id: int = Field(gt=0)
    symptom_text: str = Field(min_length=5, max_length=4000)
    risk_level: Literal["low", "medium", "high", "critical"] = "medium"
    assigned_to: Optional[str] = Field(default=None, max_length=120)

class IncidentUpdate(BaseModel):
    diagnosis: Optional[str] = Field(default=None, max_length=8000)
    fix_steps: Optional[str] = Field(default=None, max_length=8000)
    risk_level: Optional[Literal["low", "medium", "high", "critical"]] = None
    acknowledged: Optional[bool] = None
    resolved: Optional[bool] = None
    assigned_to: Optional[str] = Field(default=None, max_length=120)
    operator_feedback: Optional[str] = Field(default=None, max_length=4000)


class IncidentOut(ApiModel):
    id: int
    asset_id: int
    symptom_text: str
    diagnosis: Optional[str] = None
    fix_steps: Optional[str] = None
    risk_level: str
    resolved: bool
    acknowledged: bool
    assigned_to: Optional[str] = None
    operator_feedback: Optional[str] = None
    created_at: datetime
    acknowledged_at: Optional[datetime] = None
    resolved_at: Optional[datetime] = None
    updated_at: datetime

# ── NodeConfidence ───────────────────────────────────────────────────────────
class NodeConfidenceOut(ApiModel):
    id: int
    asset_id: int
    confidence_score: float
    updated_at: datetime


class AssetDocumentOut(ApiModel):
    id: int
    asset_id: int
    title: str
    filename: str
    media_type: str
    size_bytes: int
    checksum_sha256: str
    status: Literal["uploaded", "indexing", "ready", "failed"]
    created_at: datetime
    indexed_at: Optional[datetime] = None


class DiagnosticRequest(BaseModel):
    asset_id: int = Field(gt=0)
    query: str = Field(min_length=5, max_length=2000)

    @field_validator("query")
    @classmethod
    def normalize_query(cls, value: str) -> str:
        return " ".join(value.split())


class DiagnosticSource(BaseModel):
    label: str
    document_id: Optional[int] = None
    excerpt: Optional[str] = None


class DiagnosticResponse(BaseModel):
    answer: str
    confidence: float = Field(ge=0, le=1)
    severity: Literal["normal", "warning", "critical", "unknown"]
    sources: list[DiagnosticSource]
    generated_at: datetime


class AgentToolCallOut(ApiModel):
    id: int
    run_id: int
    tool_name: str
    arguments: dict[str, object]
    result: dict[str, object]
    success: bool
    duration_ms: int
    created_at: datetime

    @field_validator("arguments", "result", mode="before")
    @classmethod
    def normalize_tool_json(cls, value: object) -> dict[str, object]:
        return value if isinstance(value, dict) else {}


class AgentRunOut(ApiModel):
    id: int
    asset_id: Optional[int] = None
    incident_id: Optional[int] = None
    trigger: Literal["scheduled", "incident", "anomaly", "drift", "manual"]
    status: Literal[
        "pending", "running", "completed", "failed", "model_unavailable"
    ]
    severity: Literal["normal", "warning", "critical", "unknown"]
    query: Optional[str] = None
    summary: Optional[str] = None
    confidence: Optional[float] = Field(default=None, ge=0, le=1)
    model_name: Optional[str] = None
    evidence: dict[str, object]
    error: Optional[str] = None
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    tool_calls: list[AgentToolCallOut] = Field(default_factory=list)


class AgentMemoryOut(ApiModel):
    id: int
    asset_id: int
    source_run_id: Optional[int] = None
    category: str
    content: str
    evidence: dict[str, object]
    confidence: float
    created_at: datetime
    updated_at: datetime


class AgentRunRequest(BaseModel):
    asset_id: int = Field(gt=0)
    query: Optional[str] = Field(default=None, min_length=5, max_length=2000)

    @field_validator("query")
    @classmethod
    def normalize_agent_query(cls, value: Optional[str]) -> Optional[str]:
        return " ".join(value.split()) if value else value


class AgentStatus(BaseModel):
    state: Literal["idle", "analyzing", "attention", "model_unavailable"]
    pending_runs: int
    attention_runs: int
    review_interval_minutes: int
    next_review_at: Optional[datetime]
    active_run: Optional[AgentRunOut] = None
    last_run: Optional[AgentRunOut] = None


class ReadingsPage(BaseModel):
    items: list[SensorReadingOut]
    total: int
    limit: int
    offset: int


class AssetOperationalState(BaseModel):
    asset_id: int
    code: str
    name: str
    state: Literal["nominal", "warning", "critical", "offline", "no_data"]
    active_channels: int
    alarm_channels: int
    silent_channels: int
    throughput: Optional[float] = None


class OperationsOverview(BaseModel):
    generated_at: datetime
    window_hours: int
    asset_count: int
    nominal_assets: int
    warning_assets: int
    critical_assets: int
    offline_assets: int
    configured_channels: int
    active_channels: int
    alarm_channels: int
    readings_in_window: int
    open_incidents: int
    unacknowledged_incidents: int
    average_throughput: Optional[float]
    assets: list[AssetOperationalState]


class DriftAnalysis(BaseModel):
    asset_id: int
    asset_code: str
    asset_name: str
    sensor_key: str
    sensor_label: str
    unit: str
    state: Literal[
        "insufficient", "stale", "stable", "watching", "predicted", "breached"
    ]
    severity: Literal["none", "low", "medium", "high", "critical"]
    direction: Literal["rising", "falling", "stable"]
    point_count: int
    latest_value: Optional[float] = None
    normal_min: float
    normal_max: float
    observed_from: Optional[datetime] = None
    observed_to: Optional[datetime] = None
    observed_hours: float
    slope_per_hour: Optional[float] = None
    normalized_slope_per_hour: Optional[float] = None
    projected_value: Optional[float] = None
    projected_at: Optional[datetime] = None
    threshold_value: Optional[float] = None
    estimated_threshold_at: Optional[datetime] = None
    eta_hours: Optional[float] = None
    confidence: float = Field(ge=0, le=1)
    reason: str


class DriftOverview(BaseModel):
    generated_at: datetime
    forecast_hours: int
    asset_count: int
    channel_count: int
    predicted_count: int
    watching_count: int
    breached_count: int
    stable_count: int
    stale_count: int
    insufficient_count: int
    analyses: list[DriftAnalysis]


class LoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=1, max_length=256)


class UserOut(ApiModel):
    id: int
    username: str
    display_name: str
    role: Literal["operator", "maintenance", "manager", "admin"]
    active: bool


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_at: datetime
    user: UserOut


class AuthConfig(BaseModel):
    enabled: bool
