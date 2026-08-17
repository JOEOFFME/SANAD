import type {
  AssetOut,
  LiveReading,
  SensorType,
  TopologyEdgeOut,
} from "@/lib/api/types";

export type TwinStatus =
  | "nominal"
  | "warning"
  | "critical"
  | "offline"
  | "no_data";

export type Vector3Tuple = [number, number, number];
export type CameraPreset = "isometric" | "top" | "line" | "focus";

export interface TwinAsset {
  asset: AssetOut;
  position: Vector3Tuple;
  rotation: Vector3Tuple;
  status: TwinStatus;
  readings: Partial<Record<SensorType, LiveReading>>;
}

export interface TwinSceneProps {
  assets: TwinAsset[];
  topology: TopologyEdgeOut[];
  selectedAssetId: number | null;
  cameraPreset: CameraPreset;
  cameraRequest: number;
  showLabels: boolean;
  showFlow: boolean;
  autoRotate: boolean;
  onSelectAsset: (assetId: number) => void;
  onReady: () => void;
}

export const STATUS_PRESENTATION: Record<
  TwinStatus,
  { label: string; color: string; className: string }
> = {
  nominal: {
    label: "Nominal",
    color: "#2563eb",
    className: "bg-blue-500",
  },
  warning: {
    label: "Risque",
    color: "#f59e0b",
    className: "bg-amber-500",
  },
  critical: {
    label: "Alarme",
    color: "#ef4444",
    className: "bg-red-500",
  },
  offline: {
    label: "Hors ligne",
    color: "#64748b",
    className: "bg-slate-500",
  },
  no_data: {
    label: "Sans données",
    color: "#94a3b8",
    className: "bg-slate-400",
  },
};

const KNOWN_LAYOUT: Record<
  string,
  { position: Vector3Tuple; rotation?: Vector3Tuple }
> = {
  TREMIE: { position: [-16, 3.8, 0] },
  FEED_CONV: { position: [-9.5, 3.5, 0] },
  HP400: { position: [-3.2, 2.5, 3.2] },
  HP300: { position: [-3.2, 2.5, -3.2] },
  CRIBLE: { position: [5.4, 2.8, 0] },
  CONV_A: { position: [12, 2.1, 1.95] },
  CONV_B: { position: [12, 1.9, -1.95] },
};

export function resolveAssetLayout(
  asset: AssetOut,
  index: number,
): Pick<TwinAsset, "position" | "rotation"> {
  const known = KNOWN_LAYOUT[asset.code];
  if (known) {
    return {
      position: known.position,
      rotation: known.rotation ?? [0, 0, 0],
    };
  }

  const row = Math.floor(index / 4);
  const column = index % 4;
  return {
    position: [-9 + column * 6, 0, -3 + row * 6],
    rotation: [0, 0, 0],
  };
}

export function deriveTwinStatus(
  readings: TwinAsset["readings"],
  connected: boolean,
): TwinStatus {
  if (!connected) return "offline";
  const values = Object.values(readings);
  if (values.length === 0) return "no_data";
  if (values.every((reading) => reading?.silent)) return "offline";
  if (values.some((reading) => reading?.anomaly)) return "critical";
  if (values.some((reading) => reading?.cascade_risk)) return "warning";
  return "nominal";
}
