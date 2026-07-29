"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CircleGauge,
  Database,
  LoaderCircle,
  Radio,
} from "lucide-react";
import { useState } from "react";
import { getOperationsOverview } from "@/lib/api/analytics";
import type { AssetOperationalStateName } from "@/lib/api/types";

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
  const data = overview.data;
  const channelCapacity = (data?.asset_count ?? 0) * 3;
  const channelAvailability = channelCapacity
    ? ((data?.active_channels ?? 0) / channelCapacity) * 100
    : 0;

  return (
    <div className="mx-auto w-full max-w-[1700px]">
      <div className="mb-5 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-brand">
            <BarChart3 className="size-3.5" />
            Pilotage usine
          </div>
          <h1 className="text-2xl font-bold text-slate-950 sm:text-[28px]">
            Performance opérationnelle
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Disponibilité des données et état consolidé de la ligne
          </p>
        </div>
        <div className="flex rounded-md border border-slate-300 bg-white p-1">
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
                  ? "bg-brand text-white"
                  : "text-slate-600 hover:bg-slate-100"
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
          <section className="grid border-y border-slate-200 bg-white sm:grid-cols-2 xl:grid-cols-4">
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

          <section className="mt-5 overflow-hidden rounded-md border border-slate-200 bg-white shadow-panel">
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
    <div className="flex min-h-28 items-center gap-3 border-b border-slate-200 px-4 last:border-0 sm:border-r xl:border-b-0">
      <span
        className={`flex size-10 shrink-0 items-center justify-center rounded-md ${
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
