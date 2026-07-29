export type IsoDateString = string;
export type SensorType = "vibration" | "temperature" | "throughput";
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
  };
  asset_count: number;
  last_reading_at: IsoDateString | null;
}

export interface AssetIn {
  code: string;
  name: string;
  asset_type: string;
  manual_ref?: string | null;
}

export interface AssetOut {
  id: number;
  code: string;
  name: string;
  asset_type: string;
  manual_ref: string | null;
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
  active_channels: number;
  alarm_channels: number;
  readings_in_window: number;
  open_incidents: number;
  unacknowledged_incidents: number;
  average_throughput: number | null;
  assets: AssetOperationalState[];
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
