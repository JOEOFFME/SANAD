"use client";

import { AlertTriangle, LoaderCircle, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { AssetDeletionImpact, AssetOut } from "@/lib/api/types";

interface AssetDeleteDialogProps {
  asset: AssetOut;
  impact?: AssetDeletionImpact;
  loading: boolean;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

export function AssetDeleteDialog({
  asset,
  impact,
  loading,
  pending,
  error,
  onClose,
  onConfirm,
}: AssetDeleteDialogProps) {
  const [confirmation, setConfirmation] = useState("");
  const [reason, setReason] = useState("");

  useEffect(() => {
    setConfirmation("");
    setReason("");
  }, [asset.id]);

  const valid = confirmation === asset.code && reason.trim().length >= 3;
  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/35 p-3 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-asset-title"
      data-testid="asset-delete-dialog"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl">
        <header className="flex min-h-16 items-center gap-3 border-b border-slate-200 px-4">
          <span className="flex size-9 items-center justify-center rounded bg-red-50 text-red-700">
            <AlertTriangle className="size-4.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-bold uppercase text-red-700">
              Action irréversible
            </p>
            <h2 id="delete-asset-title" className="truncate text-sm font-bold text-slate-950">
              Supprimer {asset.code}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            title="Fermer"
            className="flex size-9 items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-40"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="space-y-4 px-4 py-4">
          {loading ? (
            <div className="flex min-h-28 items-center justify-center gap-2 text-xs text-slate-500">
              <LoaderCircle className="size-4 animate-spin" />
              Calcul de l’impact
            </div>
          ) : impact ? (
            <div className="grid grid-cols-3 divide-x divide-y divide-slate-200 overflow-hidden rounded border border-slate-200 bg-slate-50">
              <ImpactMetric value={impact.sensor_readings} label="Mesures" />
              <ImpactMetric value={impact.sensor_channels} label="Capteurs" />
              <ImpactMetric value={impact.topology_edges} label="Liaisons" />
              <ImpactMetric value={impact.incidents} label="Incidents" />
              <ImpactMetric value={impact.documents} label="Documents" />
              <ImpactMetric value={impact.agent_memories} label="Mémoires agent" />
            </div>
          ) : (
            <p className="rounded border border-red-200 bg-red-50 px-3 py-3 text-xs font-semibold text-red-800">
              Impossible de calculer l’impact. La suppression reste bloquée.
            </p>
          )}

          <label className="block text-[11px] font-semibold text-slate-600">
            <span className="mb-1 block">Motif de suppression</span>
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={500}
              rows={2}
              placeholder="Motif obligatoire pour le journal d’audit"
              className="w-full resize-none rounded border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-red-500"
            />
          </label>
          <label className="block text-[11px] font-semibold text-slate-600">
            <span className="mb-1 block">
              Saisir <strong className="font-mono text-slate-950">{asset.code}</strong> pour confirmer
            </span>
            <input
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="off"
              className="h-10 w-full rounded border border-slate-300 px-3 font-mono text-sm font-bold text-slate-900 outline-none focus:border-red-500"
            />
          </label>
          {impact?.agent_runs_preserved ? (
            <p className="text-[11px] leading-5 text-slate-500">
              {impact.agent_runs_preserved} exécution(s) agent resteront dans le journal d’audit sans lien actif.
            </p>
          ) : null}
          {error ? (
            <p className="text-xs font-semibold text-red-700">{error}</p>
          ) : null}
        </div>

        <footer className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="h-9 rounded border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => onConfirm(reason.trim())}
            disabled={!valid || !impact || pending}
            className="flex h-9 min-w-32 items-center justify-center gap-2 rounded bg-red-700 px-3 text-xs font-bold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {pending ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
            Supprimer
          </button>
        </footer>
      </div>
    </div>
  );
}

function ImpactMetric({ value, label }: { value: number; label: string }) {
  return (
    <div className="flex min-h-16 flex-col justify-center px-3 py-2">
      <strong className="font-mono text-base text-slate-950">
        {value.toLocaleString("fr-FR")}
      </strong>
      <span className="mt-0.5 text-[10px] text-slate-500">{label}</span>
    </div>
  );
}
