"use client";

import Image from "next/image";
import Link from "next/link";
import {
  ArrowRightLeft,
  Box,
  ChevronRight,
  Clock3,
  Factory,
  Filter,
  Layers3,
  Magnet,
  Minus,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Warehouse,
  type LucideIcon,
} from "lucide-react";
import type { AssetOut, LiveReading } from "@/lib/api/types";
import { getMachineImage } from "@/lib/machine-images";
import { getSensorPresentation } from "@/lib/sensor-presentation";
import { formatReading } from "@/lib/telemetry";

interface EquipmentCardProps {
  asset: AssetOut;
  readings: Partial<Record<string, LiveReading>>;
  connected: boolean;
}

const assetPresentation: Record<
  string,
  { icon: LucideIcon; label: string }
> = {
  hopper: { icon: Box, label: "Trémie" },
  conveyor: { icon: ArrowRightLeft, label: "Convoyeur" },
  crusher: { icon: Factory, label: "Concasseur" },
  screen: { icon: Filter, label: "Crible" },
  feeder: { icon: Layers3, label: "Alimentateur" },
  separator: { icon: Magnet, label: "Séparateur" },
  stacker: { icon: ArrowRightLeft, label: "Stacker" },
  silo: { icon: Warehouse, label: "Silo" },
};

const trendPresentation = {
  rising: { icon: TrendingUp, label: "En hausse" },
  falling: { icon: TrendingDown, label: "En baisse" },
  stable: { icon: Minus, label: "Stable" },
} as const;

export function EquipmentCard({ asset, readings, connected }: EquipmentCardProps) {
  const liveReadings = Object.values(readings).filter(
    (reading): reading is LiveReading => Boolean(reading),
  );
  const hasData = liveReadings.length > 0;
  const configuredChannels = asset.sensor_channels.filter(
    (channel) => channel.enabled,
  );
  const missingChannels = configuredChannels.filter(
    (channel) => !readings[channel.sensor_key],
  ).length;
  const alarm = liveReadings.some((reading) => reading.anomaly);
  const cascadeRisk = liveReadings.some((reading) => reading.cascade_risk);
  const silent = liveReadings.some((reading) => reading.silent);
  const status = !connected
    ? "offline"
    : alarm
      ? "alarm"
      : silent
        ? "offline"
      : cascadeRisk || (hasData && missingChannels > 0)
        ? "warning"
        : hasData
          ? "normal"
          : "waiting";

  const statusPresentation = {
    normal: {
      label: "Nominal",
      dot: "bg-blue-500",
      border: "border-t-blue-500",
      badge: "bg-blue-50 text-blue-800",
    },
    warning: {
      label: "Risque cascade",
      dot: "bg-amber-500",
      border: "border-t-amber-500",
      badge: "bg-amber-50 text-amber-800",
    },
    alarm: {
      label: "Alarme",
      dot: "bg-red-500",
      border: "border-t-red-500",
      badge: "bg-red-50 text-red-800",
    },
    offline: {
      label: "Hors connexion",
      dot: "bg-slate-400",
      border: "border-t-slate-400",
      badge: "bg-slate-100 text-slate-700",
    },
    waiting: {
      label: "En attente",
      dot: "bg-sky-500",
      border: "border-t-sky-500",
      badge: "bg-sky-50 text-sky-800",
    },
  }[status];

  const assetType = assetPresentation[asset.asset_type] ?? {
    icon: Factory,
    label: asset.asset_type,
  };
  const AssetIcon = assetType.icon;
  const machineImage = getMachineImage(asset.image_key ?? asset.asset_type);
  const latestTimestamp = liveReadings
    .map((reading) => reading.timestamp)
    .sort()
    .at(-1);

  return (
    <article
      className={`flex min-h-[286px] flex-col overflow-hidden rounded-lg border border-t-[3px] border-white bg-white shadow-[0_5px_20px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-slate-200/80 transition-shadow hover:shadow-[0_10px_28px_rgba(15,23,42,0.1)] ${statusPresentation.border}`}
    >
      <header className="flex min-h-[72px] items-center gap-3 border-b border-slate-100 px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
          <AssetIcon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate text-xs font-bold text-slate-500">{asset.code}</p>
            <span className="text-[10px] text-slate-300">/</span>
            <p className="truncate text-[11px] text-slate-500">{assetType.label}</p>
          </div>
          <h3 className="mt-0.5 truncate text-sm font-bold text-slate-950">
            {asset.name}
          </h3>
        </div>
        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-bold ${statusPresentation.badge}`}
        >
          <span className={`size-1.5 rounded-full ${statusPresentation.dot}`} />
          {statusPresentation.label}
        </span>
      </header>

      <div className="relative h-32 shrink-0 border-b border-slate-100 bg-[#f3f6f9]">
        {machineImage ? (
          <Image
            src={machineImage}
            alt={`Illustration de ${asset.name}`}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1536px) 50vw, 25vw"
            className="object-contain px-5 py-2"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-300">
            <AssetIcon className="size-12" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="max-h-56 flex-1 divide-y divide-slate-100 overflow-y-auto px-4">
        {configuredChannels.map((channel) => {
          const reading = readings[channel.sensor_key];
          const presentation = getSensorPresentation(channel.sensor_type);
          const SensorIcon = presentation.icon;
          const trend = reading ? trendPresentation[reading.trend] : null;
          const TrendIcon = trend?.icon ?? Minus;

          return (
            <div key={channel.sensor_key} className="grid min-h-14 grid-cols-[1fr_auto] items-center gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <SensorIcon
                  className={`size-4 shrink-0 ${reading?.anomaly ? "text-red-600" : "text-slate-400"}`}
                  aria-hidden="true"
                />
                <span className="truncate text-xs font-medium text-slate-600">
                  {channel.label}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`whitespace-nowrap font-mono text-xs font-bold ${reading?.anomaly ? "text-red-700" : "text-slate-900"}`}
                >
                  {formatReading(reading)}
                </span>
                <span
                  className={`flex size-6 items-center justify-center rounded ${
                    reading?.anomaly
                      ? "bg-red-100 text-red-700"
                      : "bg-slate-100 text-slate-500"
                  }`}
                  title={trend?.label ?? "Tendance indisponible"}
                >
                  <TrendIcon className="size-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          );
        })}
      </div>

      <footer className="flex min-h-11 items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/80 px-4 text-[10px] text-slate-500">
        <span className="flex min-w-0 items-center gap-1.5">
          <Clock3 className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">
            Source {latestTimestamp?.slice(11, 19) ?? "--:--:--"}
          </span>
        </span>
        {cascadeRisk ? (
          <span className="flex shrink-0 items-center gap-1 font-bold text-amber-700">
            <ShieldAlert className="size-3.5" aria-hidden="true" />
            Impact aval
          </span>
        ) : (
          <Link
            href={`/equipements?asset=${asset.id}`}
            className="flex shrink-0 items-center gap-1 font-bold text-blue-700"
          >
            Ouvrir <ChevronRight className="size-3" />
          </Link>
        )}
      </footer>
    </article>
  );
}
