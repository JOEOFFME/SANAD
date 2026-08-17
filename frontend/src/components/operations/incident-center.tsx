"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardPlus,
  Clock3,
  Filter,
  LoaderCircle,
  ShieldAlert,
  UserRound,
  Wrench,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { listAssets } from "@/lib/api/assets";
import {
  createIncident,
  listIncidents,
  updateIncident,
} from "@/lib/api/incidents";
import type {
  IncidentOut,
  IncidentRisk,
  IncidentUpdate,
} from "@/lib/api/types";

const riskLabels: Record<IncidentRisk, string> = {
  low: "Faible",
  medium: "Moyen",
  high: "Élevé",
  critical: "Critique",
};

const riskStyles: Record<IncidentRisk, string> = {
  low: "bg-slate-100 text-slate-700",
  medium: "bg-amber-50 text-amber-800",
  high: "bg-orange-50 text-orange-800",
  critical: "bg-red-50 text-red-800",
};

export function IncidentCenter() {
  const queryClient = useQueryClient();
  const [showResolved, setShowResolved] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [assetId, setAssetId] = useState("");
  const [symptom, setSymptom] = useState("");
  const [risk, setRisk] = useState<IncidentRisk>("medium");
  const [assignee, setAssignee] = useState("");

  const assets = useQuery({ queryKey: ["assets"], queryFn: listAssets });
  const incidents = useQuery({
    queryKey: ["incidents"],
    queryFn: () => listIncidents(),
    refetchInterval: 15_000,
  });
  const create = useMutation({
    mutationFn: createIncident,
    onSuccess: async (incident) => {
      setSymptom("");
      setAssignee("");
      setSelectedId(incident.id);
      await queryClient.invalidateQueries({ queryKey: ["incidents"] });
    },
  });
  const update = useMutation({
    mutationFn: ({
      incidentId,
      payload,
    }: {
      incidentId: number;
      payload: IncidentUpdate;
    }) => updateIncident(incidentId, payload),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["incidents"] }),
  });

  useEffect(() => {
    if (!assetId && assets.data?.[0]) setAssetId(String(assets.data[0].id));
  }, [assetId, assets.data]);

  const visible = useMemo(
    () =>
      (incidents.data ?? []).filter(
        (incident) => showResolved || !incident.resolved,
      ),
    [incidents.data, showResolved],
  );
  const selected =
    incidents.data?.find((incident) => incident.id === selectedId) ?? null;
  const open = (incidents.data ?? []).filter((incident) => !incident.resolved);
  const pending = open.filter((incident) => !incident.acknowledged);
  const critical = open.filter((incident) => incident.risk_level === "critical");

  return (
    <div className="w-full">
      <div className="mb-6">
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-blue-700">
          <Wrench className="size-3.5" />
          Maintenance
        </div>
        <h1 className="text-2xl font-bold text-slate-950 sm:text-[26px]">
          Incidents et interventions
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Qualification, prise en charge et clôture des événements de la ligne
        </p>
      </div>

      <section className="mb-4 grid gap-3 sm:grid-cols-3">
        <Metric label="Incidents ouverts" value={open.length} icon={ShieldAlert} />
        <Metric
          label="À acquitter"
          value={pending.length}
          icon={Clock3}
          warning={pending.length > 0}
        />
        <Metric
          label="Critiques"
          value={critical.length}
          icon={AlertTriangle}
          danger={critical.length > 0}
        />
      </section>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
          <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-2">
            <div>
              <h2 className="text-sm font-bold text-slate-950">
                Registre d’intervention
              </h2>
              <p className="text-xs text-slate-500">
                {visible.length} événement{visible.length === 1 ? "" : "s"}
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Filter className="size-3.5" />
              <input
                type="checkbox"
                checked={showResolved}
                onChange={(event) => setShowResolved(event.target.checked)}
                className="size-4 accent-blue-600"
              />
              Inclure les clôturés
            </label>
          </div>

          {incidents.isPending ? (
            <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-slate-500">
              <LoaderCircle className="size-4 animate-spin" />
              Chargement du registre
            </div>
          ) : incidents.isError ? (
            <div className="flex min-h-64 items-center justify-center text-sm font-semibold text-red-700">
              Le registre est indisponible.
            </div>
          ) : visible.length === 0 ? (
            <div className="flex min-h-64 flex-col items-center justify-center text-center">
              <CheckCircle2 className="size-7 text-blue-600" />
              <p className="mt-3 text-sm font-bold text-slate-900">
                Aucun incident ouvert
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {visible.map((incident) => {
                const asset = assets.data?.find(
                  (item) => item.id === incident.asset_id,
                );
                const active = incident.id === selectedId;
                return (
                  <button
                    key={incident.id}
                    type="button"
                    onClick={() => setSelectedId(incident.id)}
                    className={`grid w-full gap-3 px-4 py-3 text-left sm:grid-cols-[110px_minmax(0,1fr)_120px_110px] sm:items-center ${
                      active ? "bg-blue-50" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-500">
                      #{incident.id} · {asset?.code ?? "Actif"}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {incident.symptom_text}
                      </span>
                      <span className="mt-0.5 block text-[11px] text-slate-500">
                        {new Intl.DateTimeFormat("fr-FR", {
                          dateStyle: "short",
                          timeStyle: "short",
                        }).format(new Date(incident.created_at))}
                      </span>
                    </span>
                    <span
                      className={`w-fit rounded px-2 py-1 text-[10px] font-bold ${riskStyles[incident.risk_level]}`}
                    >
                      {riskLabels[incident.risk_level]}
                    </span>
                    <span className="text-xs font-semibold text-slate-600">
                      {incident.resolved
                        ? "Clôturé"
                        : incident.acknowledged
                          ? "Pris en charge"
                          : "Nouveau"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {selected ? (
            <IncidentEditor
              key={`${selected.id}-${selected.updated_at}`}
              incident={selected}
              pending={update.isPending}
              onUpdate={(payload) =>
                update.mutate({ incidentId: selected.id, payload })
              }
            />
          ) : null}
        </section>

        <aside className="self-start overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
          <div className="border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <ClipboardPlus className="size-4 text-brand" />
              <h2 className="text-sm font-bold text-slate-950">
                Déclarer un incident
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Enregistrement immédiat dans le registre
            </p>
          </div>
          <form
            className="space-y-3 p-4"
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate({
                asset_id: Number(assetId),
                symptom_text: symptom.trim(),
                risk_level: risk,
                assigned_to: assignee.trim() || null,
              });
            }}
          >
            <FieldLabel label="Équipement">
              <select
                value={assetId}
                onChange={(event) => setAssetId(event.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-sm font-semibold outline-none focus:border-blue-500 focus:bg-white"
              >
                {assets.data?.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.code} · {asset.name}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Symptôme observé">
              <textarea
                required
                minLength={5}
                rows={5}
                value={symptom}
                onChange={(event) => setSymptom(event.target.value)}
                className="w-full resize-none rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm outline-none focus:border-blue-500 focus:bg-white"
                placeholder="Décrire les faits observables…"
              />
            </FieldLabel>
            <FieldLabel label="Niveau de risque">
              <select
                value={risk}
                onChange={(event) =>
                  setRisk(event.target.value as IncidentRisk)
                }
                className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-3 text-sm outline-none focus:border-blue-500 focus:bg-white"
              >
                {Object.entries(riskLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </FieldLabel>
            <FieldLabel label="Responsable">
              <div className="relative">
                <UserRound className="absolute left-3 top-3 size-4 text-slate-400" />
                <input
                  value={assignee}
                  onChange={(event) => setAssignee(event.target.value)}
                className="h-11 w-full rounded-lg border border-slate-200 bg-slate-50/70 pl-9 pr-3 text-sm outline-none focus:border-blue-500 focus:bg-white"
                  placeholder="Équipe ou technicien"
                />
              </div>
            </FieldLabel>
            <button
              type="submit"
              disabled={!assetId || symptom.trim().length < 5 || create.isPending}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:bg-slate-300"
            >
              {create.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <ClipboardPlus className="size-4" />
              )}
              Enregistrer
            </button>
            {create.isError ? (
              <p className="text-xs font-semibold text-red-700">
                {create.error.message}
              </p>
            ) : null}
          </form>
        </aside>
      </div>
    </div>
  );
}

function IncidentEditor({
  incident,
  pending,
  onUpdate,
}: {
  incident: IncidentOut;
  pending: boolean;
  onUpdate: (payload: IncidentUpdate) => void;
}) {
  const [diagnosis, setDiagnosis] = useState(incident.diagnosis ?? "");
  const [fixSteps, setFixSteps] = useState(incident.fix_steps ?? "");
  const [feedback, setFeedback] = useState(incident.operator_feedback ?? "");
  const [assignee, setAssignee] = useState(incident.assigned_to ?? "");

  return (
    <div className="border-t-2 border-blue-200 bg-slate-50 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-slate-950">
          Intervention #{incident.id}
        </h3>
        <div className="flex gap-2">
          {!incident.acknowledged ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => onUpdate({ acknowledged: true })}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-blue-300 bg-white px-3 text-xs font-bold text-blue-800"
            >
              <Check className="size-3.5" />
              Acquitter
            </button>
          ) : null}
          {!incident.resolved ? (
            <button
              type="button"
              disabled={pending || !diagnosis.trim() || !fixSteps.trim()}
              onClick={() =>
                onUpdate({
                  diagnosis: diagnosis.trim(),
                  fix_steps: fixSteps.trim(),
                  operator_feedback: feedback.trim() || null,
                  assigned_to: assignee.trim() || null,
                  resolved: true,
                })
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-brand px-3 text-xs font-bold text-white disabled:bg-slate-300"
            >
              <CheckCircle2 className="size-3.5" />
              Clôturer
            </button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <EditorField label="Diagnostic">
          <textarea
            rows={4}
            value={diagnosis}
            disabled={incident.resolved}
            onChange={(event) => setDiagnosis(event.target.value)}
            className="w-full resize-none rounded-md border border-slate-300 bg-white p-3 text-sm disabled:bg-slate-100"
          />
        </EditorField>
        <EditorField label="Actions correctives">
          <textarea
            rows={4}
            value={fixSteps}
            disabled={incident.resolved}
            onChange={(event) => setFixSteps(event.target.value)}
            className="w-full resize-none rounded-md border border-slate-300 bg-white p-3 text-sm disabled:bg-slate-100"
          />
        </EditorField>
        <EditorField label="Responsable">
          <input
            value={assignee}
            disabled={incident.resolved}
            onChange={(event) => setAssignee(event.target.value)}
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
          />
        </EditorField>
        <EditorField label="Retour opérateur">
          <input
            value={feedback}
            disabled={incident.resolved}
            onChange={(event) => setFeedback(event.target.value)}
            className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-100"
          />
        </EditorField>
      </div>
      {!incident.resolved ? (
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            onUpdate({
              diagnosis: diagnosis.trim() || null,
              fix_steps: fixSteps.trim() || null,
              operator_feedback: feedback.trim() || null,
              assigned_to: assignee.trim() || null,
            })
          }
          className="mt-3 h-8 rounded-md border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700"
        >
          Enregistrer le suivi
        </button>
      ) : null}
    </div>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  warning,
  danger,
}: {
  label: string;
  value: number;
  icon: typeof Wrench;
  warning?: boolean;
  danger?: boolean;
}) {
  return (
    <div className="flex min-h-[88px] items-center gap-3 rounded-lg border border-white bg-white px-4 shadow-[0_3px_14px_rgba(15,23,42,0.06)] ring-1 ring-inset ring-slate-200/80">
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${danger ? "bg-red-50 text-red-600" : warning ? "bg-amber-50 text-amber-700" : "bg-slate-100 text-slate-500"}`}>
        <Icon className="size-5" />
      </span>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-xl font-bold text-slate-950">{value}</p>
      </div>
    </div>
  );
}

function FieldLabel({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-xs font-semibold text-slate-700">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function EditorField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="text-xs font-semibold text-slate-600">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}
