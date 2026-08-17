"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Clock3,
  Radio,
} from "lucide-react";
import { useMemo, useState } from "react";
import { listAssets, listTopology } from "@/lib/api/assets";
import { scanForAnomalies } from "@/lib/api/sensors";
import { selectLatestReadings } from "@/lib/telemetry";
import { useLiveStore } from "@/stores/live-store";
import { EquipmentCard } from "./equipment-card";
import { NextUpdateSection } from "./next-update-section";
import { ProcessFlow } from "./process-flow";

export function SupervisionDashboard() {
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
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

  const anomaliesQuery = useQuery({
    queryKey: ["anomalies"],
    queryFn: scanForAnomalies,
    refetchInterval: 10_000,
  });

  const latestReadings = useMemo(() => selectLatestReadings(readings), [readings]);
  const latestChannels = [...latestReadings.values()].reduce(
    (count, assetReadings) => count + Object.keys(assetReadings).length,
    0,
  );
  const silentChannels = [...latestReadings.values()].reduce(
    (count, assetReadings) =>
      count +
      Object.values(assetReadings).filter((reading) => reading?.silent).length,
    0,
  );
  const expectedChannels = (assetsQuery.data ?? []).reduce(
    (count, asset) =>
      count + asset.sensor_channels.filter((channel) => channel.enabled).length,
    0,
  );
  const missingChannels = Math.max(0, expectedChannels - latestChannels);
  const unavailableChannels = silentChannels + missingChannels;
  const activeChannels = Math.max(0, latestChannels - silentChannels);
  const findings = anomaliesQuery.data ?? [];
  const connected = connectionStatus === "connected";
  const lineState = !connected
    ? { label: "Connexion interrompue", tone: "danger" as const }
    : anomaliesQuery.isError
      ? { label: "Surveillance dégradée", tone: "danger" as const }
    : latestChannels === 0
      ? { label: "En attente de télémétrie", tone: "waiting" as const }
      : activeChannels === 0
        ? { label: "Capteurs silencieux", tone: "danger" as const }
        : unavailableChannels > 0
          ? { label: "Télémétrie partielle", tone: "warning" as const }
      : findings.length > 0
        ? { label: "Attention requise", tone: "warning" as const }
        : { label: "Production nominale", tone: "normal" as const };

  const selectedAsset = assetsQuery.data?.find(
    (asset) => asset.id === selectedAssetId,
  );

  function selectAsset(assetId: number | null) {
    setSelectedAssetId(assetId);
  }

  return (
    <div className="w-full">
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-blue-700">
            <Radio className="size-3.5" aria-hidden="true" />
            Temps réel
          </div>
          <h1 className="text-2xl font-bold text-slate-950 sm:text-[26px]">
            Supervision en direct
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Ligne de concassage · Jumeau opérationnel
          </p>
        </div>

        <div className="flex w-fit items-center gap-2 rounded-lg border border-white bg-white/80 px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm backdrop-blur-xl">
          <span className={`size-2 rounded-full ${lineState.tone === "normal" ? "bg-emerald-500" : lineState.tone === "warning" ? "bg-amber-500" : "bg-red-500"}`} />
          {lineState.label}
        </div>
      </div>

      <section className="overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
        <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 sm:px-5">
          <div>
            <h2 className="text-sm font-bold text-slate-950">Synoptique du procédé</h2>
            <p className="text-xs text-slate-500">Flux matière et état des équipements</p>
          </div>
          <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-600">
            <Legend color="bg-emerald-500" label="Nominal" />
            <Legend color="bg-amber-500" label="Risque" />
            <Legend color="bg-red-500" label="Alarme" />
            <span className="hidden items-center gap-1.5 text-slate-500 sm:flex">
              <Clock3 className="size-3.5" />
              {lastMessageAt
                ? new Intl.DateTimeFormat("fr-FR", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  }).format(new Date(lastMessageAt))
                : "--:--:--"}
            </span>
          </div>
        </div>

        <div className="grid xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="min-w-0">
            {assetsQuery.isError || topologyQuery.isError ? (
              <div className="flex h-[560px] flex-col items-center justify-center bg-slate-100 px-6 text-center">
                <AlertTriangle className="mb-3 size-6 text-red-600" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-900">Synoptique indisponible</p>
                <p className="mt-1 text-xs text-slate-500">
                  Les équipements ou leurs liaisons n’ont pas pu être chargés.
                </p>
              </div>
            ) : assetsQuery.data && topologyQuery.data ? (
              <ProcessFlow
                assets={assetsQuery.data}
                links={topologyQuery.data}
                readings={latestReadings}
                connected={connected}
                onSelectAsset={selectAsset}
              />
            ) : (
              <div className="flex h-[560px] items-center justify-center bg-slate-100 text-sm text-slate-500">
                Chargement du synoptique…
              </div>
            )}
          </div>
          <aside className="border-t border-slate-200 bg-slate-50/70 p-4 xl:border-l xl:border-t-0">
            {selectedAsset ? (
              <div>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-blue-700">
                      Machine sélectionnée
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Détails temps réel
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectAsset(null)}
                    className="rounded-md px-2 py-1 text-[11px] font-semibold text-slate-500 hover:bg-white hover:text-slate-900"
                  >
                    Fermer
                  </button>
                </div>
                <EquipmentCard
                  asset={selectedAsset}
                  readings={latestReadings.get(selectedAsset.id) ?? {}}
                  connected={connected}
                />
              </div>
            ) : (
              <div className="flex min-h-[320px] flex-col items-center justify-center px-6 text-center xl:min-h-[680px]">
                <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-blue-100 text-blue-700">
                  <Radio className="size-5" aria-hidden="true" />
                </span>
                <p className="text-sm font-bold text-slate-900">
                  Sélectionnez une machine
                </p>
                <p className="mt-1 max-w-[220px] text-xs leading-5 text-slate-500">
                  Cliquez sur une image dans le synoptique pour afficher ses capteurs et son état.
                </p>
              </div>
            )}
          </aside>
        </div>
      </section>

      <NextUpdateSection
        lastMessageAt={lastMessageAt}
        connectionStatus={connectionStatus}
        channelCount={latestChannels}
      />
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`size-2 rounded-full ${color}`} aria-hidden="true" />
      {label}
    </span>
  );
}
