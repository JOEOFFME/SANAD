from pydantic import BaseModel, ConfigDict, Field, field_validator
from datetime import datetime
from typing import Literal, Optional


class ApiModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)

# ── Asset ────────────────────────────────────────────────────────────────────
class AssetOut(ApiModel):
    id: int
    code: str
    name: str
    asset_type: str
    manual_ref: Optional[str] = None

class AssetIn(BaseModel):
    code: str = Field(min_length=2, max_length=40, pattern=r"^[A-Z0-9_-]+$")
    name: str = Field(min_length=2, max_length=160)
    asset_type: str = Field(min_length=2, max_length=60)
    manual_ref: Optional[str] = None

# ── SensorReading ────────────────────────────────────────────────────────────
class SensorReadingIn(BaseModel):
    asset_id: int = Field(gt=0)
    sensor_type: Literal["vibration", "temperature", "throughput"]
    value: float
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
    from_asset_id: int
    to_asset_id: int
    relation: str = "feeds_into"

class TopologyEdgeOut(ApiModel):
    id: int
    from_asset_id: int
    to_asset_id: int
    relation: str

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
    active_channels: int
    alarm_channels: int
    readings_in_window: int
    open_incidents: int
    unacknowledged_incidents: int
    average_throughput: Optional[float]
    assets: list[AssetOperationalState]


class LoginRequest(BaseModel):
    username: str = Field(min_length=2, max_length=80)
    password: str = Field(min_length=8, max_length=256)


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
