"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock3,
  History,
  LoaderCircle,
  Send,
  ShieldAlert,
  TimerReset,
  Wrench,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  getAgentStatus,
  listAgentMemories,
  listAgentRuns,
  requestAgentRun,
} from "@/lib/api/agent";
import { listAssets } from "@/lib/api/assets";
import type {
  AgentRun,
  AgentSeverity,
  AgentStatus,
  AgentTrigger,
} from "@/lib/api/types";


type AgentTab = "analysis" | "history" | "memory";

const triggerLabels: Record<AgentTrigger, string> = {
  scheduled: "Revue planifiée",
  incident: "Incident",
  anomaly: "Anomalie détectée",
  drift: "Dérive prédite",
  manual: "Demande opérateur",
};

const toolLabels: Record<string, string> = {
  latest_telemetry: "Télémétrie actuelle",
  analyze_sensor_chart: "Lecture des courbes",
  inspect_incidents: "Historique incidents",
  inspect_topology: "Relations amont-aval",
  search_documentation: "Documentation technique",
  recall_memory: "Mémoire de l'actif",
};

export function AgentOrb() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AgentTab>("analysis");
  const [selectedAssetId, setSelectedAssetId] = useState<number | null>(null);
  const [question, setQuestion] = useState("");
  const queryClient = useQueryClient();

  const assetsQuery = useQuery({ queryKey: ["assets"], queryFn: listAssets });
  const statusQuery = useQuery({
    queryKey: ["agent", "status"],
    queryFn: getAgentStatus,
    refetchInterval: 10_000,
  });
  const runsQuery = useQuery({
    queryKey: ["agent", "runs"],
    queryFn: () => listAgentRuns({ limit: 40 }),
    enabled: open,
    refetchInterval: open ? 10_000 : false,
  });
  const memoriesQuery = useQuery({
    queryKey: ["agent", "memories", selectedAssetId],
    queryFn: () => listAgentMemories(selectedAssetId as number, 30),
    enabled: open && selectedAssetId !== null,
  });

  useEffect(() => {
    if (selectedAssetId === null && assetsQuery.data?.[0]) {
      setSelectedAssetId(assetsQuery.data[0].id);
    }
  }, [assetsQuery.data, selectedAssetId]);

  const requestMutation = useMutation({
    mutationFn: () =>
      requestAgentRun(selectedAssetId as number, question.trim()),
    onSuccess: () => {
      setQuestion("");
      setTab("analysis");
      void queryClient.invalidateQueries({ queryKey: ["agent"] });
    },
  });

  const status = statusQuery.data;
  const runs = runsQuery.data ?? [];
  const activeRun = status?.active_run ?? runs.find(isActiveRun) ?? null;
  const latestRun = activeRun ?? runs[0] ?? status?.last_run ?? null;
  const selectedAsset = assetsQuery.data?.find(
    (asset) => asset.id === selectedAssetId,
  );
  const assetsById = useMemo(
    () => new Map((assetsQuery.data ?? []).map((asset) => [asset.id, asset])),
    [assetsQuery.data],
  );
  const visualState = getVisualState(status, statusQuery.isError);

  function submitQuestion(event: FormEvent) {
    event.preventDefault();
    if (selectedAssetId === null || question.trim().length < 5) return;
    requestMutation.mutate();
  }

  return (
    <>
      {open ? (
        <section
          className="agent-orb fixed inset-x-3 bottom-[calc(152px_+_env(safe-area-inset-bottom))] z-50 flex max-h-[calc(100dvh-170px)] flex-col overflow-hidden rounded-lg border border-white bg-white/95 shadow-[0_24px_70px_rgba(15,23,42,0.24)] ring-1 ring-inset ring-slate-200 backdrop-blur-2xl sm:inset-x-auto sm:right-5 sm:w-[430px] lg:bottom-24 lg:max-h-[calc(100dvh-7rem)]"
          aria-label="Agent opérationnel SANAD"
        >
          <header className="flex min-h-16 items-center gap-3 border-b border-slate-200 bg-white/80 px-4 text-slate-950">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700">
              <Bot className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-sm font-bold">Agent opérationnel</h2>
                <span className={`size-2 rounded-full ${visualState.dot}`} />
              </div>
              <p className="truncate text-[11px] text-slate-500">
                {visualState.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex size-8 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              aria-label="Fermer l'agent"
              title="Fermer"
            >
              <X className="size-4" />
            </button>
          </header>

          <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 p-1">
            <AgentTabButton
              active={tab === "analysis"}
              icon={Activity}
              label="Analyse"
              onClick={() => setTab("analysis")}
            />
            <AgentTabButton
              active={tab === "history"}
              icon={History}
              label="Historique"
              onClick={() => setTab("history")}
            />
            <AgentTabButton
              active={tab === "memory"}
              icon={BrainCircuit}
              label="Mémoire"
              onClick={() => setTab("memory")}
            />
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {tab === "analysis" ? (
              <div className="space-y-4 p-4">
                <ReviewCadence status={status} />

                {latestRun ? (
                  <RunAnalysis run={latestRun} assetName={
                    latestRun.asset_id
                      ? assetsById.get(latestRun.asset_id)?.name
                      : undefined
                  } />
                ) : (
                  <div className="border-y border-slate-200 py-5 text-center">
                    <p className="text-xs font-bold text-slate-800">
                      Aucune analyse enregistrée
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      La première revue automatique sera lancée par le superviseur.
                    </p>
                  </div>
                )}

                <form onSubmit={submitQuestion} className="border-t border-slate-200 pt-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <label htmlFor="agent-asset" className="text-xs font-bold text-slate-800">
                      Interroger un actif
                    </label>
                    <select
                      id="agent-asset"
                      value={selectedAssetId ?? ""}
                      onChange={(event) => setSelectedAssetId(Number(event.target.value))}
                      className="h-8 max-w-[220px] rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold text-slate-800"
                    >
                      {(assetsQuery.data ?? []).map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.code} · {asset.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <textarea
                    value={question}
                    onChange={(event) => setQuestion(event.target.value)}
                    rows={3}
                    maxLength={2000}
                    placeholder={`Symptôme ou question${selectedAsset ? ` sur ${selectedAsset.code}` : ""}`}
                    className="w-full resize-none rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                  {requestMutation.isError ? (
                    <p className="mt-2 text-xs font-semibold text-red-700">
                      {requestMutation.error.message}
                    </p>
                  ) : null}
                  <button
                    type="submit"
                    disabled={
                      selectedAssetId === null ||
                      question.trim().length < 5 ||
                      requestMutation.isPending
                    }
                    className="mt-2 flex h-9 items-center gap-2 rounded bg-blue-700 px-3 text-xs font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {requestMutation.isPending ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Send className="size-4" />
                    )}
                    Lancer l&apos;analyse
                  </button>
                </form>
              </div>
            ) : null}

            {tab === "history" ? (
              <div className="divide-y divide-slate-200">
                {runs.length ? (
                  runs.map((run) => (
                    <HistoryRow
                      key={run.id}
                      run={run}
                      assetCode={
                        run.asset_id ? assetsById.get(run.asset_id)?.code : undefined
                      }
                    />
                  ))
                ) : (
                  <EmptyState label="Aucun cycle agent enregistré." />
                )}
              </div>
            ) : null}

            {tab === "memory" ? (
              <div>
                <div className="sticky top-0 z-10 border-b border-slate-200 bg-white p-3">
                  <select
                    value={selectedAssetId ?? ""}
                    onChange={(event) => setSelectedAssetId(Number(event.target.value))}
                    className="h-9 w-full rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800"
                    aria-label="Actif de la mémoire"
                  >
                    {(assetsQuery.data ?? []).map((asset) => (
                      <option key={asset.id} value={asset.id}>
                        {asset.code} · {asset.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="divide-y divide-slate-200">
                  {memoriesQuery.isPending ? (
                    <EmptyState label="Chargement de la mémoire…" loading />
                  ) : memoriesQuery.data?.length ? (
                    memoriesQuery.data.map((memory) => (
                      <article key={memory.id} className="px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[10px] font-bold uppercase text-blue-700">
                            {memoryCategory(memory.category)}
                          </p>
                          <time className="text-[10px] text-slate-400">
                            {formatDate(memory.updated_at)}
                          </time>
                        </div>
                        <p className="mt-1 whitespace-pre-line text-xs leading-5 text-slate-700">
                          {memory.content}
                        </p>
                      </article>
                    ))
                  ) : (
                    <EmptyState label="Aucune mémoire pour cet actif." />
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </section>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`agent-orb fixed bottom-[calc(84px_+_env(safe-area-inset-bottom))] right-4 z-50 flex size-14 items-center justify-center rounded-full border-2 border-white text-white shadow-[0_8px_24px_rgba(15,23,42,0.22)] transition-transform hover:scale-105 lg:bottom-5 lg:right-5 ${visualState.button}`}
        aria-label={open ? "Fermer l'agent SANAD" : "Ouvrir l'agent SANAD"}
        aria-expanded={open}
        title={`Agent SANAD · ${visualState.label}`}
      >
        {visualState.spinning ? (
          <LoaderCircle className="size-6 animate-spin" />
        ) : (
          <Bot className="size-6" />
        )}
        {(status?.attention_runs ?? 0) > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex min-w-5 items-center justify-center rounded-full border-2 border-white bg-red-600 px-1 text-[9px] font-bold leading-4">
            {Math.min(status?.attention_runs ?? 0, 99)}
          </span>
        ) : null}
      </button>
    </>
  );
}

function ReviewCadence({ status }: { status?: AgentStatus }) {
  return (
    <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
      <span className="flex size-8 shrink-0 items-center justify-center rounded bg-blue-50 text-blue-700">
        <TimerReset className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold text-slate-800">
          Surveillance automatique · {status?.review_interval_minutes ?? 30} min
        </p>
        <p className="truncate text-[10px] text-slate-500">
          Prochaine revue {status?.next_review_at ? formatRelative(status.next_review_at) : "en attente"}
        </p>
      </div>
      {(status?.pending_runs ?? 0) > 0 ? (
        <span className="rounded bg-blue-50 px-2 py-1 text-[10px] font-bold text-blue-700">
          {status?.pending_runs} en file
        </span>
      ) : null}
    </div>
  );
}

function RunAnalysis({ run, assetName }: { run: AgentRun; assetName?: string }) {
  const active = isActiveRun(run);
  const unavailable = run.status === "model_unavailable";
  return (
    <article>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase text-slate-500">
            {triggerLabels[run.trigger]}
          </p>
          <h3 className="truncate text-sm font-bold text-slate-950">
            {assetName ?? "Actif SANAD"}
          </h3>
        </div>
        <SeverityBadge severity={run.severity} active={active} />
      </div>

      {active ? (
        <div className="mt-4 flex items-center gap-2 bg-blue-50 px-3 py-3 text-xs font-semibold text-blue-800">
          <LoaderCircle className="size-4 animate-spin" />
          Analyse des mesures et du contexte en cours…
        </div>
      ) : unavailable ? (
        <div className="mt-4 border-l-2 border-amber-500 bg-amber-50 px-3 py-3">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-900">
            <AlertTriangle className="size-4" /> Modèle indisponible
          </p>
          <p className="mt-1 text-[11px] leading-4 text-amber-800">
            {run.error ?? "Aucune réponse n'a été produite."}
          </p>
        </div>
      ) : run.status === "failed" ? (
        <div className="mt-4 border-l-2 border-red-500 bg-red-50 px-3 py-3 text-xs text-red-800">
          {run.error ?? "Le cycle d'analyse a échoué."}
        </div>
      ) : run.summary ? (
        <div className="mt-3">
          <p className="whitespace-pre-line text-sm leading-6 text-slate-800">
            {run.summary}
          </p>
          {run.confidence !== null ? (
            <p className="mt-2 text-[10px] font-semibold text-slate-500">
              Confiance {Math.round(run.confidence * 100)} %
            </p>
          ) : null}
        </div>
      ) : null}

      {run.tool_calls.length ? (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase text-slate-500">
            <Wrench className="size-3" /> Outils utilisés
          </p>
          <div className="space-y-1">
            {run.tool_calls.map((tool) => (
              <details key={tool.id} className="group rounded border border-slate-200 bg-slate-50">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 text-[11px] font-semibold text-slate-700">
                  {tool.success ? (
                    <CheckCircle2 className="size-3.5 text-blue-600" />
                  ) : (
                    <ShieldAlert className="size-3.5 text-red-600" />
                  )}
                  <span className="flex-1">{toolLabels[tool.tool_name] ?? tool.tool_name}</span>
                  <span className="font-mono text-[9px] text-slate-400">{tool.duration_ms} ms</span>
                </summary>
                <pre className="max-h-40 overflow-auto border-t border-slate-200 p-2 text-[9px] leading-4 text-slate-600">
                  {JSON.stringify(tool.result, null, 2)}
                </pre>
              </details>
            ))}
          </div>
        </div>
      ) : null}
    </article>
  );
}

function HistoryRow({ run, assetCode }: { run: AgentRun; assetCode?: string }) {
  return (
    <article className="px-4 py-3">
      <div className="flex items-center gap-2">
        <SeverityIcon severity={run.severity} status={run.status} />
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-800">
          {assetCode ?? "Actif supprimé"} · {triggerLabels[run.trigger]}
        </p>
        <time className="text-[9px] text-slate-400">{formatDate(run.created_at)}</time>
      </div>
      {run.summary ? (
        <p className="mt-1 line-clamp-2 pl-5 text-[11px] leading-4 text-slate-600">
          {run.summary}
        </p>
      ) : run.error ? (
        <p className="mt-1 line-clamp-2 pl-5 text-[11px] leading-4 text-amber-700">
          {run.error}
        </p>
      ) : null}
    </article>
  );
}

function SeverityIcon({ severity, status }: { severity: AgentSeverity; status: AgentRun["status"] }) {
  if (status === "pending" || status === "running") {
    return <LoaderCircle className="size-3.5 animate-spin text-blue-600" />;
  }
  if (severity === "critical") return <ShieldAlert className="size-3.5 text-red-600" />;
  if (severity === "warning") return <AlertTriangle className="size-3.5 text-amber-600" />;
  return <CheckCircle2 className="size-3.5 text-blue-600" />;
}

function SeverityBadge({ severity, active }: { severity: AgentSeverity; active: boolean }) {
  const styles = active
    ? "bg-blue-50 text-blue-700"
    : severity === "critical"
      ? "bg-red-50 text-red-700"
      : severity === "warning"
        ? "bg-amber-50 text-amber-700"
        : "bg-slate-100 text-slate-600";
  const label = active
    ? "Analyse"
    : severity === "critical"
      ? "Critique"
      : severity === "warning"
        ? "Attention"
        : severity === "normal"
          ? "Nominal"
          : "À confirmer";
  return <span className={`rounded px-2 py-1 text-[9px] font-bold uppercase ${styles}`}>{label}</span>;
}

function AgentTabButton({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: typeof Activity;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-9 items-center justify-center gap-1.5 rounded text-[11px] font-bold ${
        active ? "bg-white text-blue-800 shadow-sm" : "text-slate-500 hover:text-slate-800"
      }`}
    >
      <Icon className="size-3.5" /> {label}
    </button>
  );
}

function EmptyState({ label, loading = false }: { label: string; loading?: boolean }) {
  return (
    <div className="flex min-h-32 items-center justify-center gap-2 px-4 text-xs text-slate-500">
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : <Clock3 className="size-4" />}
      {label}
    </div>
  );
}

function getVisualState(status: AgentStatus | undefined, offline: boolean) {
  if (offline) {
    return { label: "Service agent inaccessible", dot: "bg-red-500", button: "bg-slate-700", spinning: false };
  }
  if (status?.state === "analyzing") {
    return { label: "Analyse en cours", dot: "bg-blue-400 animate-pulse", button: "bg-blue-700", spinning: true };
  }
  if (status?.state === "attention") {
    return { label: "Attention requise", dot: "bg-red-500", button: "bg-red-700", spinning: false };
  }
  if (status?.state === "model_unavailable") {
    return { label: "Modèle indisponible", dot: "bg-amber-500", button: "bg-amber-700", spinning: false };
  }
  return { label: "Surveillance active", dot: "bg-blue-400", button: "bg-[#174b6b]", spinning: false };
}

function isActiveRun(run: AgentRun) {
  return run.status === "pending" || run.status === "running";
}

function memoryCategory(category: string) {
  return {
    incident_analysis: "Analyse incident",
    anomaly_analysis: "Analyse anomalie",
    predictive_drift: "Dérive prédictive",
    operator_exchange: "Échange opérateur",
    health_review: "Revue de santé",
  }[category] ?? category.replaceAll("_", " ");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatRelative(value: string) {
  const minutes = Math.round((new Date(value).getTime() - Date.now()) / 60_000);
  if (minutes <= 0) return "maintenant";
  if (minutes < 60) return `dans ${minutes} min`;
  return `à ${new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(value))}`;
}
