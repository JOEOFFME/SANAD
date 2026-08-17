"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Bot,
  Clock3,
  Database,
  FileText,
  RadioTower,
  RefreshCw,
  Server,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { getPlatformStatus, getReadiness } from "@/lib/api/system";
import { useLiveStore } from "@/stores/live-store";

export function SystemHealth({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const connectionStatus = useLiveStore((state) => state.connectionStatus);
  const lastStreamAt = useLiveStore((state) => state.lastStreamAt);
  const readiness = useQuery({
    queryKey: ["system", "health"],
    queryFn: getReadiness,
    refetchInterval: 30_000,
  });
  const details = useQuery({
    queryKey: ["system", "status"],
    queryFn: getPlatformStatus,
    enabled: open,
    refetchInterval: open ? 10_000 : false,
  });

  const online = readiness.data?.status === "ready";
  const subscriber = readiness.data?.checks.subscriber;
  const telemetry = readiness.data?.checks.telemetry;
  const presentation = readiness.isPending
    ? { label: "Vérification", tone: "pending" as const }
    : !online
      ? { label: "Plateforme indisponible", tone: "danger" as const }
      : subscriber !== "connected"
        ? { label: "Ingestion hors ligne", tone: "warning" as const }
        : telemetry !== "ok"
          ? { label: "Source terrain silencieuse", tone: "warning" as const }
          : { label: "Opérationnel", tone: "normal" as const };

  const toneClass = {
    normal: "border-blue-200 bg-blue-50 text-blue-700",
    warning: "border-amber-200 bg-amber-50 text-amber-700",
    danger: "border-red-200 bg-red-50 text-red-700",
    pending: "border-slate-200 bg-slate-100 text-slate-500",
  }[presentation.tone];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`flex items-center gap-2.5 text-left transition-colors hover:bg-slate-100 ${
          compact
            ? "rounded-lg px-3 py-1.5 ring-1 ring-inset ring-slate-200/70"
            : "gap-3 rounded-lg px-2 py-1"
        }`}
        aria-label={`État de la plateforme: ${presentation.label}`}
        aria-haspopup="dialog"
      >
        <span
          className={`flex shrink-0 items-center justify-center rounded-lg border ${
            compact ? "size-7" : "size-9"
          } ${toneClass}`}
        >
          {readiness.isPending ? (
            <RefreshCw className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Activity className="size-4" aria-hidden="true" />
          )}
        </span>
        <span className="min-w-0">
          <span
            className={`${compact ? "text-[9px]" : "text-xs"} block font-medium text-slate-500`}
          >
            Plateforme SANAD
          </span>
          <span
            className={`${compact ? "max-w-48 text-[11px]" : "text-sm"} block truncate font-semibold text-slate-900`}
          >
            {presentation.label}
          </span>
        </span>
      </button>

      {open ? createPortal(
        <div className="fixed inset-0 z-[90]" role="presentation">
          <button
            type="button"
            className="absolute inset-0 bg-slate-950/25 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
            aria-label="Fermer l’état de la plateforme"
          />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="system-health-title"
            className="absolute inset-x-3 bottom-3 max-h-[calc(100dvh-1.5rem)] overflow-y-auto rounded-lg border border-white/80 bg-white/95 shadow-2xl backdrop-blur-2xl sm:inset-x-auto sm:bottom-auto sm:right-5 sm:top-20 sm:w-[430px]"
          >
            <header className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-xl">
              <div>
                <p className="text-[10px] font-bold uppercase text-blue-700">
                  État opérationnel
                </p>
                <h2 id="system-health-title" className="mt-0.5 text-base font-bold text-slate-950">
                  Chaîne de données SANAD
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                aria-label="Fermer"
              >
                <X className="size-4" />
              </button>
            </header>

            {details.isPending ? (
              <div className="flex min-h-72 items-center justify-center gap-2 text-sm font-semibold text-slate-500">
                <RefreshCw className="size-4 animate-spin text-blue-600" />
                Diagnostic en cours
              </div>
            ) : details.isError || !details.data ? (
              <div className="p-5">
                <div className="border-l-4 border-red-500 bg-red-50 p-4 text-sm text-red-900">
                  Le diagnostic détaillé n’est pas disponible. La vérification simple reste active.
                </div>
                <button
                  type="button"
                  onClick={() => details.refetch()}
                  className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-slate-900 px-4 text-xs font-semibold text-white"
                >
                  <RefreshCw className="size-3.5" /> Réessayer
                </button>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50">
                  <Metric value={details.data.asset_count} label="Actifs" />
                  <Metric value={details.data.enabled_channel_count} label="Capteurs" />
                  <Metric value={details.data.open_incident_count} label="Incidents" />
                  <Metric value={details.data.ready_document_count} label="Documents" />
                </div>

                <div className="divide-y divide-slate-200 px-4">
                  <StatusRow
                    icon={Server}
                    label="API"
                    value="Disponible"
                    detail={`Active depuis ${formatDuration(details.data.uptime_seconds)}`}
                    state="normal"
                  />
                  <StatusRow
                    icon={Database}
                    label="PostgreSQL"
                    value={details.data.database.state === "ok" ? "Disponible" : "Indisponible"}
                    detail={`${formatNumber(details.data.database.latency_ms, 2)} ms de réponse`}
                    state={details.data.database.state === "ok" ? "normal" : "danger"}
                  />
                  <StatusRow
                    icon={RadioTower}
                    label="Subscriber MQTT"
                    value={ingestionLabel(details.data.ingestion.state)}
                    detail={`Heartbeat ${formatRelative(details.data.ingestion.last_heartbeat_at)}`}
                    state={
                      details.data.ingestion.state === "connected"
                        ? "normal"
                        : details.data.ingestion.state === "connecting"
                          ? "warning"
                          : "danger"
                    }
                  />
                  <StatusRow
                    icon={Clock3}
                    label="Publisher terrain"
                    value={telemetryLabel(details.data.telemetry.state)}
                    detail={`Dernière mesure ${formatRelative(details.data.telemetry.last_reading_at)}`}
                    state={details.data.telemetry.state === "fresh" ? "normal" : "warning"}
                  />
                  <StatusRow
                    icon={Activity}
                    label="Flux vers cet écran"
                    value={streamLabel(connectionStatus)}
                    detail={`Dernière activité ${formatRelative(lastStreamAt)}`}
                    state={connectionStatus === "connected" ? "normal" : "warning"}
                  />
                  <StatusRow
                    icon={Bot}
                    label="Agent industriel"
                    value={agentLabel(details.data.agent.state)}
                    detail={
                      details.data.agent.last_run_at
                        ? `Dernière exécution ${formatRelative(details.data.agent.last_run_at)}`
                        : "Aucune exécution enregistrée"
                    }
                    state={details.data.agent.state === "active" ? "normal" : "warning"}
                  />
                </div>

                <div className="border-t border-slate-200 bg-slate-50 px-4 py-3">
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <Counter value={details.data.ingestion.messages_received} label="reçus" />
                    <Counter value={details.data.ingestion.messages_persisted} label="enregistrés" />
                    <Counter
                      value={details.data.ingestion.messages_rejected}
                      label="rejetés"
                      warning={details.data.ingestion.messages_rejected > 0}
                    />
                  </div>
                  {details.data.ingestion.last_error ? (
                    <div className="mt-3 flex gap-2 border-l-4 border-amber-500 bg-amber-50 px-3 py-2 text-[11px] leading-4 text-amber-900">
                      <Wrench className="mt-0.5 size-3.5 shrink-0" />
                      <span className="break-words">{details.data.ingestion.last_error}</span>
                    </div>
                  ) : null}
                  <div className="mt-3 flex items-center justify-between text-[10px] text-slate-500">
                    <span className="flex items-center gap-1.5">
                      <FileText className="size-3" /> Topic {details.data.ingestion.topic}
                    </span>
                    <span>Actualisé {formatRelative(details.data.checked_at)}</span>
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

function StatusRow({
  icon: Icon,
  label,
  value,
  detail,
  state,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  detail: string;
  state: "normal" | "warning" | "danger";
}) {
  const presentation = {
    normal: "bg-blue-50 text-blue-700",
    warning: "bg-amber-50 text-amber-700",
    danger: "bg-red-50 text-red-700",
  }[state];
  return (
    <div className="flex min-h-16 items-center gap-3 py-3">
      <span className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${presentation}`}>
        <Icon className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[10px] font-semibold text-slate-500">{label}</span>
        <span className="block break-words text-sm font-bold leading-5 text-slate-900">{value}</span>
      </span>
      <span className="max-w-40 text-right text-[10px] leading-4 text-slate-500">{detail}</span>
    </div>
  );
}

function Metric({ value, label }: { value: number; label: string }) {
  return (
    <div className="border-r border-slate-200 px-2 py-3 last:border-r-0">
      <strong className="block text-base text-slate-950">{formatNumber(value)}</strong>
      <span className="block text-[9px] font-medium text-slate-500">{label}</span>
    </div>
  );
}

function Counter({
  value,
  label,
  warning = false,
}: {
  value: number;
  label: string;
  warning?: boolean;
}) {
  return (
    <div>
      <strong className={`block text-sm ${warning ? "text-amber-700" : "text-slate-900"}`}>
        {formatNumber(value)}
      </strong>
      <span className="text-[9px] text-slate-500">messages {label}</span>
    </div>
  );
}

function ingestionLabel(state: string) {
  if (state === "connected") return "Connecté au broker";
  if (state === "connecting") return "Connexion en cours";
  if (state === "stale") return "Heartbeat perdu";
  if (state === "unknown") return "Non enregistré";
  return "Déconnecté du broker";
}

function telemetryLabel(state: string) {
  if (state === "fresh") return "Mesures fraîches";
  if (state === "stale") return "Aucune trame récente";
  return "Aucune mesure";
}

function streamLabel(state: string) {
  if (state === "connected") return "Connecté";
  if (state === "connecting") return "Connexion en cours";
  return "Reconnexion automatique";
}

function agentLabel(state: string) {
  if (state === "active") return "Actif";
  if (state === "limited") return "Limité sans modèle";
  return "Désactivé";
}

function formatRelative(value: string | null) {
  if (!value) return "jamais";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1_000));
  if (seconds < 10) return "à l’instant";
  if (seconds < 60) return `il y a ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

function formatDuration(seconds: number) {
  if (seconds < 60) return `${seconds} s`;
  if (seconds < 3_600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)} h`;
  return `${Math.floor(seconds / 86_400)} j`;
}

function formatNumber(value: number, digits = 0) {
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}
