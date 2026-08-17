"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Box,
  Camera,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  Gauge,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCcw,
  Route,
  Thermometer,
  Vibrate,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { listAssets, listTopology } from "@/lib/api/assets";
import type { LiveReading } from "@/lib/api/types";
import { formatReading, selectLatestReadings } from "@/lib/telemetry";
import { useLiveStore } from "@/stores/live-store";
import type { CameraPreset, TwinAsset, TwinSceneProps } from "./types";
import {
  deriveTwinStatus,
  resolveAssetLayout,
  STATUS_PRESENTATION,
} from "./types";

const IndustrialTwinScene = dynamic<TwinSceneProps>(
  () =>
    import("./industrial-scene").then((module) => module.IndustrialTwinScene),
  {
    ssr: false,
    loading: () => <SceneLoading />,
  },
);

const cameraPresets: Array<{
  value: Exclude<CameraPreset, "focus">;
  label: string;
}> = [
  { value: "isometric", label: "Iso" },
  { value: "top", label: "Dessus" },
  { value: "line", label: "Ligne" },
];

export function TwinWorkspace() {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
  const [cameraPreset, setCameraPreset] =
    useState<CameraPreset>("isometric");
  const [cameraRequest, setCameraRequest] = useState(0);
  const [showLabels, setShowLabels] = useState(true);
  const [showFlow, setShowFlow] = useState(true);
  const [autoRotate, setAutoRotate] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const readings = useLiveStore((state) => state.readings);
  const connectionStatus = useLiveStore((state) => state.connectionStatus);
  const lastMessageAt = useLiveStore((state) => state.lastMessageAt);

  const assetsQuery = useQuery({
    queryKey: ["assets"],
    queryFn: listAssets,
  });
  const topologyQuery = useQuery({
    queryKey: ["topology"],
    queryFn: listTopology,
  });
  const latestReadings = useMemo(
    () => selectLatestReadings(readings),
    [readings],
  );
  const connected = connectionStatus === "connected";
  const twinAssets = useMemo<TwinAsset[]>(
    () =>
      (assetsQuery.data ?? []).map((asset, index) => {
        const assetReadings = latestReadings.get(asset.id) ?? {};
        return {
          asset,
          ...resolveAssetLayout(asset, index),
          readings: assetReadings,
          status: deriveTwinStatus(assetReadings, connected),
        };
      }),
    [assetsQuery.data, connected, latestReadings],
  );

  useEffect(() => {
    const firstAsset = twinAssets.at(0);
    if (
      firstAsset &&
      !twinAssets.some((item) => item.asset.id === selectedAssetId)
    ) {
      setSelectedAssetId(firstAsset.asset.id);
    }
  }, [selectedAssetId, twinAssets]);

  useEffect(() => {
    const handleFullscreen = () =>
      setFullscreen(document.fullscreenElement === workspaceRef.current);
    document.addEventListener("fullscreenchange", handleFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreen);
  }, []);

  const selected = twinAssets.find(
    (item) => item.asset.id === selectedAssetId,
  );
  const counts = twinAssets.reduce(
    (result, item) => {
      result[item.status] += 1;
      return result;
    },
    { nominal: 0, warning: 0, critical: 0, offline: 0, no_data: 0 },
  );
  const channels = [...latestReadings.values()].flatMap((assetReadings) =>
    Object.values(assetReadings),
  );
  const activeChannels = channels.filter((reading) => !reading?.silent).length;
  const dataError = assetsQuery.isError || topologyQuery.isError;
  const loading = assetsQuery.isPending || topologyQuery.isPending;

  const selectAsset = (assetId: number) => {
    setSelectedAssetId(assetId);
  };

  const requestCamera = (preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraRequest((request) => request + 1);
  };
  const handleSceneReady = useCallback(() => setSceneReady(true), []);

  const toggleFullscreen = async () => {
    if (!workspaceRef.current) return;
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await workspaceRef.current.requestFullscreen();
    }
  };

  return (
    <div
      ref={workspaceRef}
      className="relative h-[calc(100dvh-4rem)] min-h-[620px] overflow-hidden bg-[#09121a] text-white lg:h-[calc(100dvh-7rem)]"
      aria-label="Jumeau numérique 3D de la ligne de concassage"
    >
      <div className="absolute inset-0">
        {dataError ? (
          <div className="flex h-full items-center justify-center bg-[#09121a] px-6 text-center">
            <div>
              <AlertTriangle className="mx-auto size-7 text-red-400" />
              <p className="mt-3 text-sm font-bold">
                Le jumeau ne peut pas charger les actifs
              </p>
              <button
                type="button"
                onClick={() => {
                  assetsQuery.refetch();
                  topologyQuery.refetch();
                }}
                className="mt-4 inline-flex h-9 items-center gap-2 rounded-md bg-blue-600 px-4 text-xs font-bold hover:bg-blue-500"
              >
                <RefreshCcw className="size-3.5" />
                Réessayer
              </button>
            </div>
          </div>
        ) : loading ? (
          <SceneLoading />
        ) : (
          <IndustrialTwinScene
            assets={twinAssets}
            topology={topologyQuery.data ?? []}
            selectedAssetId={selectedAssetId}
            cameraPreset={cameraPreset}
            cameraRequest={cameraRequest}
            showLabels={showLabels}
            showFlow={showFlow}
            autoRotate={autoRotate}
            onSelectAsset={selectAsset}
            onReady={handleSceneReady}
          />
        )}
      </div>

      {!dataError && !loading && !sceneReady ? (
        <div className="pointer-events-none absolute inset-0 z-[5]">
          <SceneLoading />
        </div>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-20 bg-[#071018]/55" />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex min-h-16 items-start justify-between gap-4 px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase text-blue-300">
            <Box className="size-3.5" />
            Jumeau opérationnel
          </div>
          <h1 className="mt-1 truncate text-lg font-bold sm:text-xl">
            Ligne de concassage · Vue 3D
          </h1>
        </div>
        <div className="pointer-events-auto flex items-center gap-2">
          <ConnectionBadge
            connected={connected}
            activeChannels={activeChannels}
            totalChannels={channels.length || 21}
          />
          <button
            type="button"
            onClick={toggleFullscreen}
            className="flex size-9 items-center justify-center rounded-md border border-slate-600 bg-[#101b25]/90 text-slate-200 hover:border-blue-400 hover:text-white"
            aria-label={fullscreen ? "Quitter le plein écran" : "Plein écran"}
            title={fullscreen ? "Quitter le plein écran" : "Plein écran"}
          >
            {fullscreen ? (
              <Minimize2 className="size-4" />
            ) : (
              <Maximize2 className="size-4" />
            )}
          </button>
        </div>
      </header>

      <aside className="pointer-events-auto absolute bottom-20 left-4 top-20 z-20 hidden w-56 overflow-hidden border border-slate-700 bg-[#101a23]/98 shadow-2xl lg:flex lg:flex-col">
        <div className="border-b border-slate-700 px-3 py-3">
          <p className="text-[10px] font-bold uppercase text-slate-400">
            Actifs de la ligne
          </p>
          <p className="mt-1 text-xs text-slate-300">
            {twinAssets.length} équipements · {topologyQuery.data?.length ?? 0} liaisons
          </p>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {twinAssets.map((item) => {
            const status = STATUS_PRESENTATION[item.status];
            const active = item.asset.id === selectedAssetId;
            return (
              <button
                key={item.asset.id}
                type="button"
                onClick={() => selectAsset(item.asset.id)}
                className={`mb-1 flex min-h-12 w-full items-center gap-2 rounded-md px-2.5 text-left transition-colors ${
                  active
                    ? "bg-blue-500/20 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
                aria-pressed={active}
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: status.color }}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[10px] font-black text-slate-400">
                    {item.asset.code}
                  </span>
                  <span className="block truncate text-xs font-semibold">
                    {item.asset.name}
                  </span>
                </span>
                <ChevronRight className="size-3.5 text-slate-500" />
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-3 gap-px border-t border-slate-700 bg-slate-700">
          <StatusCount label="Nominal" value={counts.nominal} color="#2563eb" />
          <StatusCount
            label="Risque"
            value={counts.warning + counts.critical}
            color={counts.critical > 0 ? "#ef4444" : "#f59e0b"}
          />
          <StatusCount
            label="Indispo."
            value={counts.offline + counts.no_data}
            color="#94a3b8"
          />
        </div>
      </aside>

      <div className="pointer-events-auto absolute left-1/2 top-[76px] z-20 flex -translate-x-1/2 items-center gap-1 border border-slate-700 bg-[#101a23]/98 p-1 shadow-xl">
        {cameraPresets.map((preset) => (
          <button
            key={preset.value}
            type="button"
            onClick={() => requestCamera(preset.value)}
            className={`h-8 min-w-14 rounded px-2 text-[10px] font-bold transition-colors ${
              cameraPreset === preset.value
                ? "bg-blue-600 text-white"
                : "text-slate-300 hover:bg-slate-800"
            }`}
            aria-pressed={cameraPreset === preset.value}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="pointer-events-auto absolute bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-white/15 bg-[#101a23]/90 p-1.5 shadow-2xl backdrop-blur-xl lg:bottom-4">
        <ToolButton
          icon={Crosshair}
          label="Centrer l’actif"
          active={cameraPreset === "focus"}
          disabled={!selected}
          onClick={() => requestCamera("focus")}
        />
        <ToolButton
          icon={showLabels ? Eye : EyeOff}
          label={showLabels ? "Masquer les étiquettes" : "Afficher les étiquettes"}
          active={showLabels}
          onClick={() => setShowLabels((visible) => !visible)}
        />
        <ToolButton
          icon={Route}
          label={showFlow ? "Masquer les flux" : "Afficher les flux"}
          active={showFlow}
          onClick={() => setShowFlow((visible) => !visible)}
        />
        <ToolButton
          icon={RefreshCcw}
          label={autoRotate ? "Arrêter la rotation" : "Rotation automatique"}
          active={autoRotate}
          onClick={() => setAutoRotate((enabled) => !enabled)}
        />
        <ToolButton
          icon={Camera}
          label="Réinitialiser la caméra"
          onClick={() => requestCamera("isometric")}
        />
      </div>

      {selected ? (
        <AssetInspector
          item={selected}
          lastMessageAt={lastMessageAt}
          onFocus={() => requestCamera("focus")}
        />
      ) : null}

    </div>
  );
}

function SceneLoading() {
  return (
    <div className="flex h-full items-center justify-center bg-[#09121a] text-white">
      <div className="text-center">
        <LoaderCircle className="mx-auto size-6 animate-spin text-blue-400" />
        <p className="mt-3 text-xs font-semibold text-slate-400">
          Chargement de la scène industrielle
        </p>
      </div>
    </div>
  );
}

function ConnectionBadge({
  connected,
  activeChannels,
  totalChannels,
}: {
  connected: boolean;
  activeChannels: number;
  totalChannels: number;
}) {
  return (
    <div className="hidden h-9 items-center gap-2 border border-slate-700 bg-[#101b25]/90 px-3 text-[10px] font-bold text-slate-200 sm:flex">
      <span
        className={`size-2 rounded-full ${
          connected && activeChannels > 0
            ? "bg-blue-500"
            : connected
              ? "bg-amber-500"
              : "bg-red-500"
        }`}
      />
      {connected ? `${activeChannels}/${totalChannels} canaux` : "Canal hors ligne"}
    </div>
  );
}

function StatusCount({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div className="bg-[#101a23] px-3 py-2">
      <p className="text-[9px] text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm font-bold" style={{ color }}>
        {value}
      </p>
    </div>
  );
}

interface ToolButtonProps {
  icon: typeof Eye;
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolButton({
  icon: Icon,
  label,
  active = false,
  disabled = false,
  onClick,
}: ToolButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex size-9 items-center justify-center rounded transition-colors ${
        active
          ? "bg-blue-600 text-white"
          : "text-slate-300 hover:bg-slate-800 hover:text-white"
      } disabled:cursor-not-allowed disabled:text-slate-600`}
      aria-label={label}
      title={label}
      aria-pressed={active}
    >
      <Icon className="size-4" />
    </button>
  );
}

function AssetInspector({
  item,
  lastMessageAt,
  onFocus,
}: {
  item: TwinAsset;
  lastMessageAt: string | null;
  onFocus: () => void;
}) {
  const status = STATUS_PRESENTATION[item.status];
  return (
    <aside className="pointer-events-auto absolute bottom-36 left-3 right-3 z-20 max-h-[230px] overflow-y-auto rounded-lg border border-white/15 bg-[#101a23]/92 shadow-2xl backdrop-blur-xl sm:bottom-auto sm:left-auto sm:right-5 sm:top-20 sm:w-[300px] sm:max-h-[calc(100%-6rem)]">
      <div className="flex items-start gap-3 border-b border-slate-700 px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-slate-800 text-blue-300">
          <Box className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="text-[10px] font-black text-blue-300">
              {item.asset.code}
            </p>
            <span className="flex items-center gap-1 text-[9px] font-bold text-slate-300">
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: status.color }}
              />
              {status.label}
            </span>
          </div>
          <h2 className="mt-1 truncate text-sm font-bold">{item.asset.name}</h2>
          <p className="mt-0.5 text-[10px] capitalize text-slate-500">
            {item.asset.asset_type}
          </p>
        </div>
        <button
          type="button"
          onClick={onFocus}
          className="flex size-8 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="Centrer la caméra sur cet actif"
          title="Centrer la caméra"
        >
          <Crosshair className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-3 border-b border-slate-700">
        <ReadingMetric
          icon={Vibrate}
          label="Vibration"
          reading={item.readings.vibration}
        />
        <ReadingMetric
          icon={Thermometer}
          label="Temp."
          reading={item.readings.temperature}
        />
        <ReadingMetric
          icon={Gauge}
          label="Débit"
          reading={item.readings.throughput}
        />
      </div>

      <div className="px-4 py-3">
        <div className="flex items-center justify-between gap-3 text-[10px]">
          <span className="flex items-center gap-1.5 text-slate-400">
            <Radio className="size-3" />
            Dernière trame
          </span>
          <span className="font-semibold text-slate-200">
            {lastMessageAt
              ? new Intl.DateTimeFormat("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                }).format(new Date(lastMessageAt))
              : "Aucune"}
          </span>
        </div>
        <Link
          href={`/equipements?asset=${item.asset.id}`}
          className="mt-3 flex h-9 items-center justify-center gap-2 rounded-md bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-500"
        >
          <Activity className="size-3.5" />
          Ouvrir le dossier actif
        </Link>
      </div>
    </aside>
  );
}

function ReadingMetric({
  icon: Icon,
  label,
  reading,
}: {
  icon: typeof Vibrate;
  label: string;
  reading: LiveReading | undefined;
}) {
  return (
    <div className="min-w-0 border-r border-slate-700 px-2 py-3 text-center last:border-r-0">
      <Icon
        className={`mx-auto size-3.5 ${
          reading?.anomaly ? "text-red-400" : "text-slate-400"
        }`}
      />
      <p className="mt-1 truncate text-[8px] text-slate-500">
        {reading ? reading.sensor_label : label}
      </p>
      <p className="mt-1 truncate text-[10px] font-bold text-slate-100">
        {formatReading(reading)}
      </p>
    </div>
  );
}
