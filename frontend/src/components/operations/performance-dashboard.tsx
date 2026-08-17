"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  ChartNoAxesCombined,
  CircleGauge,
  Clock3,
  Database,
  LoaderCircle,
  Radio,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useState } from "react";
import { getDriftOverview, getOperationsOverview } from "@/lib/api/analytics";
import type {
  AssetOperationalStateName,
  DriftAnalysis,
  DriftOverview,
} from "@/lib/api/types";

const statePresentation: Record<
  AssetOperationalStateName,
  { label: string; dot: string; badge: string }
> = {
  nominal: {
    label: "Nominal",
    dot: "bg-blue-500",
    badge: "bg-blue-50 text-blue-800",
  },
  warning: {
    label: "Attention",
    dot: "bg-amber-500",
    badge: "bg-amber-50 text-amber-800",
  },
  critical: {
    label: "Critique",
    dot: "bg-red-500",
    badge: "bg-red-50 text-red-800",
  },
  offline: {
    label: "Hors ligne",
    dot: "bg-slate-500",
    badge: "bg-slate-100 text-slate-700",
  },
  no_data: {
    label: "Sans données",
    dot: "bg-sky-500",
    badge: "bg-sky-50 text-sky-800",
  },
};

export function PerformanceDashboard() {
  const [hours, setHours] = useState(24);
  const overview = useQuery({
    queryKey: ["analytics", "overview", hours],
    queryFn: () => getOperationsOverview(hours),
    refetchInterval: 15_000,
  });
  const drift = useQuery({
    queryKey: ["analytics", "drift", hours],
    queryFn: () => getDriftOverview(hours),
    refetchInterval: 60_000,
  });
  const data = overview.data;
  const channelCapacity = data?.configured_channels ?? 0;
  const channelAvailability = channelCapacity
    ? ((data?.active_channels ?? 0) / channelCapacity) * 100
    : 0;

  return (
    <div className="w-full">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-blue-700">
            <BarChart3 className="size-3.5" />
            Pilotage usine
          </div>
          <h1 className="text-2xl font-bold text-slate-950 sm:text-[26px]">
            Performance opérationnelle
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Disponibilité des données et état consolidé de la ligne
          </p>
        </div>
        <div className="flex rounded-lg bg-slate-200/70 p-1 ring-1 ring-inset ring-slate-300/70">
          {[
            [8, "8 h"],
            [24, "24 h"],
            [168, "7 j"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setHours(Number(value))}
              className={`h-8 rounded px-3 text-xs font-bold ${
                hours === value
                  ? "bg-white text-blue-700 shadow-sm ring-1 ring-inset ring-slate-200"
                  : "text-slate-600 hover:bg-white/60"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {overview.isPending ? (
        <div className="flex min-h-[520px] items-center justify-center gap-2 text-sm text-slate-500">
          <LoaderCircle className="size-4 animate-spin" />
          Consolidation des indicateurs
        </div>
      ) : overview.isError || !data ? (
        <div className="flex min-h-[520px] flex-col items-center justify-center text-center">
          <AlertTriangle className="size-7 text-red-600" />
          <p className="mt-3 text-sm font-bold text-slate-900">
            Indicateurs indisponibles
          </p>
        </div>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              icon={Activity}
              label="Actifs nominaux"
              value={`${data.nominal_assets} / ${data.asset_count}`}
              detail={`${data.critical_assets} critique${data.critical_assets === 1 ? "" : "s"}`}
              warning={data.critical_assets > 0}
            />
            <Kpi
              icon={Radio}
              label="Canaux disponibles"
              value={`${channelAvailability.toLocaleString("fr-FR", { maximumFractionDigits: 0 })} %`}
              detail={`${data.active_channels} / ${channelCapacity} canaux`}
            />
            <Kpi
              icon={CircleGauge}
              label="Débit moyen instantané"
              value={
                data.average_throughput === null
                  ? "--"
                  : `${data.average_throughput.toLocaleString("fr-FR")} t/h`
              }
              detail="Équipements instrumentés"
            />
            <Kpi
              icon={Database}
              label={`Mesures sur ${hours === 168 ? "7 jours" : `${hours} h`}`}
              value={data.readings_in_window.toLocaleString("fr-FR")}
              detail={`${data.open_incidents} incidents ouverts`}
              warning={data.open_incidents > 0}
            />
          </section>

          <PredictiveDriftPanel
            data={drift.data}
            pending={drift.isPending}
            error={drift.isError}
          />

          <section className="mt-5 overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
            <div className="flex min-h-14 items-center justify-between border-b border-slate-200 px-4">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  Disponibilité par actif
                </h2>
                <p className="text-xs text-slate-500">
                  Dernier état consolidé des trois canaux
                </p>
              </div>
              <span className="text-[11px] font-semibold text-slate-500">
                Actualisé{" "}
                {new Intl.DateTimeFormat("fr-FR", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                }).format(new Date(data.generated_at))}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-left">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-bold">Équipement</th>
                    <th className="px-4 py-3 font-bold">État</th>
                    <th className="px-4 py-3 font-bold">Canaux actifs</th>
                    <th className="px-4 py-3 font-bold">Alarmes</th>
                    <th className="px-4 py-3 font-bold">Canaux silencieux</th>
                    <th className="px-4 py-3 text-right font-bold">Débit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.assets.map((asset) => {
                    const presentation = statePresentation[asset.state];
                    return (
                      <tr key={asset.asset_id} className="text-xs text-slate-700">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{asset.code}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {asset.name}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded px-2 py-1 font-bold ${presentation.badge}`}
                          >
                            <span className={`size-1.5 rounded-full ${presentation.dot}`} />
                            {presentation.label}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">
                          {asset.active_channels} / 3
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">
                          {asset.alarm_channels}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold">
                          {asset.silent_channels}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold">
                          {asset.throughput === null
                            ? "--"
                            : `${asset.throughput.toLocaleString("fr-FR")} t/h`}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

const driftStatePresentation = {
  breached: {
    label: "Seuil franchi",
    style: "bg-red-50 text-red-800",
  },
  predicted: {
    label: "Pré-alerte",
    style: "bg-amber-50 text-amber-800",
  },
  watching: {
    label: "À surveiller",
    style: "bg-sky-50 text-sky-800",
  },
} as const;

function PredictiveDriftPanel({
  data,
  pending,
  error,
}: {
  data: DriftOverview | undefined;
  pending: boolean;
  error: boolean;
}) {
  const actionable = (data?.analyses ?? []).filter((item) =>
    ["breached", "predicted", "watching"].includes(item.state),
  );
  const suspended =
    (data?.stale_count ?? 0) + (data?.insufficient_count ?? 0);

  return (
    <section className="mt-5 overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded bg-blue-50 text-blue-700">
            <ChartNoAxesCombined className="size-4.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-sm font-bold text-slate-950">
              Dérives prédictives
            </h2>
            <p className="text-xs text-slate-500">
              Horizon {data?.forecast_hours ?? "--"} h · seuil, ETA et confiance
            </p>
          </div>
        </div>
        {data ? (
          <div className="flex items-center gap-2 text-[11px] font-bold">
            <span className="rounded bg-amber-50 px-2 py-1 text-amber-800">
              {data.predicted_count} pré-alerte
              {data.predicted_count === 1 ? "" : "s"}
            </span>
            <span className="rounded bg-sky-50 px-2 py-1 text-sky-800">
              {data.watching_count} à surveiller
            </span>
          </div>
        ) : null}
      </div>

      {pending ? (
        <div className="flex min-h-32 items-center justify-center gap-2 text-xs text-slate-500">
          <LoaderCircle className="size-4 animate-spin" />
          Calcul des trajectoires
        </div>
      ) : error || !data ? (
        <div className="flex min-h-32 items-center justify-center gap-2 text-xs font-semibold text-red-700">
          <ShieldAlert className="size-4" />
          Prévisions indisponibles
        </div>
      ) : actionable.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-bold">Équipement / canal</th>
                <th className="px-4 py-2.5 font-bold">État</th>
                <th className="px-4 py-2.5 font-bold">Trajectoire</th>
                <th className="px-4 py-2.5 font-bold">Seuil prévu</th>
                <th className="px-4 py-2.5 font-bold">Confiance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {actionable.slice(0, 8).map((item) => (
                <DriftRow
                  key={`${item.asset_id}-${item.sensor_key}`}
                  item={item}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex min-h-32 items-center gap-3 px-5 py-5">
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded ${
              suspended ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-blue-700"
            }`}
          >
            {suspended ? (
              <Clock3 className="size-5" />
            ) : (
              <ChartNoAxesCombined className="size-5" />
            )}
          </span>
          <div>
            <p className="text-sm font-bold text-slate-900">
              {suspended
                ? "Prévision suspendue sur les canaux sans données fraîches"
                : "Aucune dérive prédite dans l’horizon"}
            </p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {suspended
                ? `${data.stale_count} canal(aux) ancien(s), ${data.insufficient_count} avec un historique insuffisant.`
                : `${data.stable_count} canal(aux) analysé(s), sans trajectoire fiable vers un seuil.`}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}

function DriftRow({ item }: { item: DriftAnalysis }) {
  const presentation =
    driftStatePresentation[
      item.state as keyof typeof driftStatePresentation
    ];
  const DirectionIcon = item.direction === "falling" ? TrendingDown : TrendingUp;
  return (
    <tr className="text-xs text-slate-700">
      <td className="px-4 py-3">
        <p className="font-bold text-slate-900">{item.asset_code}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">{item.sensor_label}</p>
      </td>
      <td className="px-4 py-3">
        <span className={`inline-flex rounded px-2 py-1 font-bold ${presentation.style}`}>
          {presentation.label}
        </span>
      </td>
      <td className="px-4 py-3">
        <span className="inline-flex items-center gap-1.5 font-mono font-bold">
          <DirectionIcon className="size-3.5 text-blue-700" />
          {item.slope_per_hour?.toLocaleString("fr-FR", {
            maximumFractionDigits: 3,
          }) ?? "--"} {item.unit}/h
        </span>
      </td>
      <td className="px-4 py-3">
        <p className="font-mono font-bold text-slate-900">
          {item.threshold_value?.toLocaleString("fr-FR")} {item.unit}
        </p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          {item.state === "breached"
            ? "Déjà franchi"
            : item.eta_hours !== null && item.eta_hours < 1
              ? `dans ${Math.max(1, Math.round(item.eta_hours * 60))} min`
              : item.eta_hours !== null
                ? `dans ${item.eta_hours.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h`
                : "ETA indisponible"}
        </p>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-blue-600"
              style={{ width: `${Math.round(item.confidence * 100)}%` }}
            />
          </div>
          <span className="font-mono font-bold">
            {Math.round(item.confidence * 100)} %
          </span>
        </div>
      </td>
    </tr>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  detail,
  warning,
}: {
  icon: typeof Activity;
  label: string;
  value: string;
  detail: string;
  warning?: boolean;
}) {
  return (
    <div className="flex min-h-28 items-center gap-3 rounded-lg border border-white bg-white px-4 shadow-[0_3px_14px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-slate-200/80">
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${
          warning ? "bg-amber-50 text-amber-700" : "bg-blue-50 text-brand"
        }`}
      >
        <Icon className="size-5" />
      </span>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-0.5 text-xl font-bold text-slate-950">{value}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">{detail}</p>
      </div>
    </div>
  );
}
