export type IsoDateString = string;
export type SensorType = string;
export type SensorTrend = "rising" | "falling" | "stable";
export type AnomalySeverity = "low" | "medium" | "high";

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  time: IsoDateString;
}

export interface ReadinessResponse {
  status: "ready" | "not_ready";
  checks: {
    database: "ok" | "error";
    assets: "ok" | "empty";
    telemetry: "ok" | "stale" | "empty";
    auth: "ok" | "empty" | "disabled";
    subscriber: "unknown" | "connecting" | "connected" | "disconnected" | "stale";
  };
  asset_count: number;
  last_reading_at: IsoDateString | null;
}

export interface PlatformStatusResponse {
  state: "operational" | "degraded" | "unavailable";
  checked_at: IsoDateString;
  api_started_at: IsoDateString;
  uptime_seconds: number;
  database: {
    state: "ok" | "error";
    latency_ms: number;
  };
  ingestion: {
    state: "unknown" | "connecting" | "connected" | "disconnected" | "stale";
    source_key: string;
    status: string;
    broker: string;
    topic: string;
    heartbeat_age_seconds: number | null;
    last_heartbeat_at: IsoDateString | null;
    last_message_at: IsoDateString | null;
    last_event_at: IsoDateString | null;
    last_persisted_at: IsoDateString | null;
    messages_received: number;
    messages_persisted: number;
    messages_rejected: number;
    last_error: string | null;
  };
  telemetry: {
    state: "fresh" | "stale" | "empty";
    last_reading_at: IsoDateString | null;
    age_seconds: number | null;
    silent_after_seconds: number;
  };
  agent: {
    state: "active" | "limited" | "disabled";
    supervisor_enabled: boolean;
    model_configured: boolean;
    model_name: string | null;
    last_run_at: IsoDateString | null;
    last_run_status: string | null;
  };
  asset_count: number;
  enabled_channel_count: number;
  open_incident_count: number;
  ready_document_count: number;
}

export interface AssetIn {
  code: string;
  name: string;
  asset_type: string;
  image_key?: string | null;
  manual_ref?: string | null;
}

export interface SensorChannelIn {
  sensor_key: string;
  sensor_type: string;
  label: string;
  unit: string;
  normal_min: number;
  normal_max: number;
  enabled: boolean;
  sort_order: number;
}

export interface SensorChannelOut extends SensorChannelIn {
  id: number;
  asset_id: number;
  created_at: IsoDateString;
  updated_at: IsoDateString;
}

export interface AssetOut {
  id: number;
  code: string;
  name: string;
  asset_type: string;
  image_key: string | null;
  manual_ref: string | null;
  sensor_channels: SensorChannelOut[];
}

export interface AssetBulkCreateIn {
  base_code: string;
  name: string;
  asset_type: string;
  image_key?: string | null;
  manual_ref?: string | null;
  quantity: number;
  x: number;
  y: number;
  sensor_channels: SensorChannelIn[];
}

export interface AssetUpdate {
  code?: string;
  name?: string;
  asset_type?: string;
  image_key?: string | null;
  manual_ref?: string | null;
  sensor_channels?: SensorChannelIn[];
}

export interface AssetReplacementIn {
  code: string;
  name: string;
  asset_type: string;
  image_key?: string | null;
  manual_ref?: string | null;
  sensor_channels: SensorChannelIn[];
  reason: string;
}

export interface AssetReplacementOut {
  asset: AssetOut;
  event_id: number;
  replaced_at: IsoDateString;
  preserved: {
    sensor_readings: number;
    incidents: number;
    documents: number;
    topology_edges: number;
  };
}

export interface AssetDeletionImpact {
  asset_id: number;
  asset_code: string;
  sensor_channels: number;
  sensor_readings: number;
  incidents: number;
  documents: number;
  agent_memories: number;
  topology_edges: number;
  agent_runs_preserved: number;
}

export interface AssetLifecycleEvent {
  id: number;
  asset_id: number | null;
  asset_code: string;
  action: "replace" | "delete";
  reason: string;
  before_state: Record<string, unknown>;
  after_state: Record<string, unknown>;
  impact: Record<string, unknown>;
  created_at: IsoDateString;
}

export interface SensorReadingIn {
  asset_id: number;
  sensor_type: string;
  value: number;
  unit: string;
}

export interface SensorReadingOut {
  id: number;
  asset_id: number;
  sensor_type: string;
  value: number;
  unit: string;
  timestamp: IsoDateString;
}

export interface TopologyEdgeIn {
  from_asset_id: number;
  to_asset_id: number;
  relation?: string;
}

export interface TopologyEdgeOut {
  id: number;
  from_asset_id: number;
  to_asset_id: number;
  relation: string;
  compatible: boolean;
  validation_code: string | null;
  validation_message: string | null;
}

export interface AssetLayoutIn {
  asset_id: number;
  x: number;
  y: number;
  visible: boolean;
}

export interface AssetLayoutOut extends AssetLayoutIn {
  id: number;
  updated_at: IsoDateString;
}

export interface AssetBulkCreateOut {
  assets: AssetOut[];
  layouts: AssetLayoutOut[];
}

export interface IncidentIn {
  asset_id: number;
  symptom_text: string;
  risk_level?: IncidentRisk;
  assigned_to?: string | null;
}

export type IncidentRisk = "low" | "medium" | "high" | "critical";

export interface IncidentOut {
  id: number;
  asset_id: number;
  symptom_text: string;
  diagnosis: string | null;
  fix_steps: string | null;
  risk_level: IncidentRisk;
  resolved: boolean;
  acknowledged: boolean;
  assigned_to: string | null;
  operator_feedback: string | null;
  created_at: IsoDateString;
  acknowledged_at: IsoDateString | null;
  resolved_at: IsoDateString | null;
  updated_at: IsoDateString;
}

export interface IncidentUpdate {
  diagnosis?: string | null;
  fix_steps?: string | null;
  risk_level?: IncidentRisk;
  acknowledged?: boolean;
  resolved?: boolean;
  assigned_to?: string | null;
  operator_feedback?: string | null;
}

export interface NodeConfidenceOut {
  id: number;
  asset_id: number;
  confidence_score: number;
  updated_at: IsoDateString;
}

export interface RelatedAsset {
  asset_id: number;
  code: string;
  name: string;
  relation: string;
}

export interface CascadeAsset {
  code: string;
  name: string;
}

export interface CascadeHop {
  hop: number;
  affected: CascadeAsset[];
}

export interface CascadeResponse {
  source_asset: string;
  cascade_chain: CascadeHop[];
  total_hops_affected: number;
}

export interface SimulatedReadingResponse {
  asset_id: number;
  sensor_type: SensorType;
  value: number;
  unit: string;
}

export interface SimulateAllResponse {
  count: number;
}

export interface NoDataReadingCheck {
  status: "no_data";
}

export interface NormalReadingCheck {
  status: "normal";
  severity: null;
  asset_id: number;
  sensor_type: SensorType;
  value: number;
  timestamp: IsoDateString;
}

export interface AnomalyReadingCheck {
  status: "anomaly";
  severity: AnomalySeverity;
  deviation_ratio: number;
  asset_id: number;
  sensor_type: SensorType;
  value: number;
  timestamp: IsoDateString;
}

export type ReadingCheck =
  | NoDataReadingCheck
  | NormalReadingCheck
  | AnomalyReadingCheck;

export interface AnomalyScanFinding extends AnomalyReadingCheck {
  asset_code: string;
  asset_name: string;
}

export interface LiveReading {
  asset_id: number;
  asset_code: string;
  asset_name: string;
  asset_type: string;
  sensor_type: SensorType;
  sensor_label: string;
  sensor_category: string;
  normal_min: number;
  normal_max: number;
  value: number;
  unit: string;
  timestamp: IsoDateString;
  anomaly: boolean;
  trend: SensorTrend;
  cascade_risk: boolean;
  silent: boolean;
}

export interface ReadingsPage {
  items: SensorReadingOut[];
  total: number;
  limit: number;
  offset: number;
}

export interface AssetDocument {
  id: number;
  asset_id: number;
  title: string;
  filename: string;
  media_type: string;
  size_bytes: number;
  checksum_sha256: string;
  status: "uploaded" | "indexing" | "ready" | "failed";
  created_at: IsoDateString;
  indexed_at: IsoDateString | null;
}

export interface AgentSource {
  label: string;
  document_id?: number;
  excerpt?: string;
}

export interface AgentFeedbackResponse {
  answer: string;
  confidence: number;
  severity: "normal" | "warning" | "critical" | "unknown";
  sources: AgentSource[];
  generated_at: IsoDateString;
}

export type AgentTrigger =
  | "scheduled"
  | "incident"
  | "anomaly"
  | "drift"
  | "manual";
export type AgentRunStatus =
  | "pending"
  | "running"
  | "completed"
  | "failed"
  | "model_unavailable";
export type AgentSeverity = "normal" | "warning" | "critical" | "unknown";

export interface AgentToolCall {
  id: number;
  run_id: number;
  tool_name: string;
  arguments: Record<string, unknown>;
  result: Record<string, unknown>;
  success: boolean;
  duration_ms: number;
  created_at: IsoDateString;
}

export interface AgentRun {
  id: number;
  asset_id: number | null;
  incident_id: number | null;
  trigger: AgentTrigger;
  status: AgentRunStatus;
  severity: AgentSeverity;
  query: string | null;
  summary: string | null;
  confidence: number | null;
  model_name: string | null;
  evidence: Record<string, unknown>;
  error: string | null;
  created_at: IsoDateString;
  started_at: IsoDateString | null;
  completed_at: IsoDateString | null;
  tool_calls: AgentToolCall[];
}

export interface AgentMemory {
  id: number;
  asset_id: number;
  source_run_id: number | null;
  category: string;
  content: string;
  evidence: Record<string, unknown>;
  confidence: number;
  created_at: IsoDateString;
  updated_at: IsoDateString;
}

export interface AgentStatus {
  state: "idle" | "analyzing" | "attention" | "model_unavailable";
  pending_runs: number;
  attention_runs: number;
  review_interval_minutes: number;
  next_review_at: IsoDateString | null;
  active_run: AgentRun | null;
  last_run: AgentRun | null;
}

export type AssetOperationalStateName =
  | "nominal"
  | "warning"
  | "critical"
  | "offline"
  | "no_data";

export interface AssetOperationalState {
  asset_id: number;
  code: string;
  name: string;
  state: AssetOperationalStateName;
  active_channels: number;
  alarm_channels: number;
  silent_channels: number;
  throughput: number | null;
}

export interface OperationsOverview {
  generated_at: IsoDateString;
  window_hours: number;
  asset_count: number;
  nominal_assets: number;
  warning_assets: number;
  critical_assets: number;
  offline_assets: number;
  configured_channels: number;
  active_channels: number;
  alarm_channels: number;
  readings_in_window: number;
  open_incidents: number;
  unacknowledged_incidents: number;
  average_throughput: number | null;
  assets: AssetOperationalState[];
}

export type DriftState =
  | "insufficient"
  | "stale"
  | "stable"
  | "watching"
  | "predicted"
  | "breached";

export type DriftSeverity = "none" | "low" | "medium" | "high" | "critical";

export interface DriftAnalysis {
  asset_id: number;
  asset_code: string;
  asset_name: string;
  sensor_key: string;
  sensor_label: string;
  unit: string;
  state: DriftState;
  severity: DriftSeverity;
  direction: SensorTrend;
  point_count: number;
  latest_value: number | null;
  normal_min: number;
  normal_max: number;
  observed_from: IsoDateString | null;
  observed_to: IsoDateString | null;
  observed_hours: number;
  slope_per_hour: number | null;
  normalized_slope_per_hour: number | null;
  projected_value: number | null;
  projected_at: IsoDateString | null;
  threshold_value: number | null;
  estimated_threshold_at: IsoDateString | null;
  eta_hours: number | null;
  confidence: number;
  reason: string;
}

export interface DriftOverview {
  generated_at: IsoDateString;
  forecast_hours: number;
  asset_count: number;
  channel_count: number;
  predicted_count: number;
  watching_count: number;
  breached_count: number;
  stable_count: number;
  stale_count: number;
  insufficient_count: number;
  analyses: DriftAnalysis[];
}

export type UserRole = "operator" | "maintenance" | "manager" | "admin";

export interface AuthUser {
  id: number;
  username: string;
  display_name: string;
  role: UserRole;
  active: boolean;
}

export interface AuthConfig {
  enabled: boolean;
}

export interface AuthResponse {
  access_token: string;
  token_type: "bearer";
  expires_at: IsoDateString;
  user: AuthUser;
}
