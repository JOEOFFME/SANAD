"use client";

import Image from "next/image";
import {
  Check,
  ChevronDown,
  CircleAlert,
  CopyPlus,
  Minus,
  Plus,
  Radio,
  Replace,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type {
  AssetBulkCreateIn,
  AssetOut,
  AssetReplacementIn,
  AssetUpdate,
  SensorChannelIn,
} from "@/lib/api/types";
import {
  MACHINE_TEMPLATES,
  SENSOR_CATALOGUE,
  defaultChannels,
  makeSensorChannel,
  type MachineTemplate,
} from "@/lib/machine-catalogue";
import { getMachineImage } from "@/lib/machine-images";
import { getSensorPresentation } from "@/lib/sensor-presentation";

type EditorMode = "new" | "edit" | "replace";

interface MachineEditorProps {
  mode: EditorMode;
  template?: MachineTemplate;
  asset?: AssetOut;
  pending: boolean;
  deleting: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (payload: AssetBulkCreateIn) => void;
  onUpdate: (payload: AssetUpdate) => void;
  onReplace: (payload: AssetReplacementIn) => void;
  onDelete: () => void;
}

interface FormState {
  code: string;
  name: string;
  quantity: number;
  assetType: string;
  imageKey: string;
  manualRef: string;
  reason: string;
  channels: SensorChannelIn[];
}

export function MachineEditor({
  mode,
  template,
  asset,
  pending,
  deleting,
  error,
  onClose,
  onCreate,
  onUpdate,
  onReplace,
  onDelete,
}: MachineEditorProps) {
  const selectedTemplate =
    template ??
    MACHINE_TEMPLATES.find((item) => item.imageKey === asset?.image_key) ??
    MACHINE_TEMPLATES.find((item) => item.assetType === asset?.asset_type) ??
    MACHINE_TEMPLATES[0]!;
  const [form, setForm] = useState<FormState>(() =>
    makeInitialState(mode, selectedTemplate, asset),
  );
  const [sensorToAdd, setSensorToAdd] = useState(
    selectedTemplate.defaultSensors[0] ?? "vibration",
  );

  useEffect(() => {
    setForm(makeInitialState(mode, selectedTemplate, asset));
    setSensorToAdd(selectedTemplate.defaultSensors[0] ?? "vibration");
  }, [asset, mode, selectedTemplate]);

  const validation = useMemo(() => validateForm(form, mode), [form, mode]);
  function selectTemplate(next: MachineTemplate) {
    setForm((current) => ({
      ...current,
      code: mode === "new" ? next.codePrefix : current.code,
      name: mode === "new" || mode === "replace" ? next.label : current.name,
      assetType: next.assetType,
      imageKey: next.imageKey,
      channels:
        mode === "new" || mode === "replace"
          ? defaultChannels(next)
          : current.channels,
    }));
  }

  function updateChannel(index: number, patch: Partial<SensorChannelIn>) {
    setForm((current) => ({
      ...current,
      channels: current.channels.map((channel, channelIndex) =>
        channelIndex === index ? { ...channel, ...patch } : channel,
      ),
    }));
  }

  function addChannel() {
    if (form.channels.length >= 30) return;
    setForm((current) => ({
      ...current,
      channels: [
        ...current.channels,
        makeSensorChannel(sensorToAdd, current.channels),
      ],
    }));
  }

  function removeChannel(index: number) {
    setForm((current) => ({
      ...current,
      channels: current.channels
        .filter((_, channelIndex) => channelIndex !== index)
        .map((channel, channelIndex) => ({
          ...channel,
          sort_order: channelIndex,
        })),
    }));
  }

  function submit() {
    if (validation || pending) return;
    const channels = form.channels.map((channel, index) => ({
      ...channel,
      sensor_key: normalizeKey(channel.sensor_key),
      sensor_type: normalizeKey(channel.sensor_type),
      label: channel.label.trim(),
      unit: channel.unit.trim(),
      sort_order: index,
    }));
    if (mode === "new") {
      onCreate({
        base_code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        asset_type: form.assetType,
        image_key: form.imageKey,
        manual_ref: form.manualRef.trim() || null,
        quantity: form.quantity,
        x: 120,
        y: 180,
        sensor_channels: channels,
      });
      return;
    }
    if (mode === "replace") {
      onReplace({
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        asset_type: form.assetType,
        image_key: form.imageKey,
        manual_ref: form.manualRef.trim() || null,
        sensor_channels: channels,
        reason: form.reason.trim(),
      });
      return;
    }
    onUpdate({
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      asset_type: form.assetType,
      image_key: form.imageKey,
      manual_ref: form.manualRef.trim() || null,
      sensor_channels: channels,
    });
  }

  return (
    <aside
      data-testid="machine-editor"
      role="dialog"
      aria-modal="true"
      aria-labelledby="machine-editor-title"
      className="fixed inset-0 z-[70] flex w-full flex-col bg-white shadow-[-12px_0_30px_rgba(15,23,42,0.15)] lg:absolute lg:inset-y-0 lg:left-auto lg:right-0 lg:max-w-[620px] lg:border-l lg:border-slate-300"
    >
      <header className="flex min-h-16 items-center gap-3 border-b border-slate-200 px-4">
        <span className="flex size-9 items-center justify-center rounded bg-blue-50 text-blue-700">
          {mode === "new" ? (
            <CopyPlus className="size-4" aria-hidden="true" />
          ) : mode === "replace" ? (
            <Replace className="size-4" aria-hidden="true" />
          ) : (
            <Radio className="size-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase text-blue-700">
            {mode === "replace" ? "Remplacement contrôlé" : "Ligne de concassage"}
          </p>
          <h2 id="machine-editor-title" className="truncate text-sm font-bold text-slate-950">
            {mode === "new"
              ? "Nouvel équipement"
              : mode === "replace"
                ? `Remplacer ${asset?.code}`
                : `Modifier ${asset?.code}`}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          title="Fermer"
          className="flex size-9 items-center justify-center rounded border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <section className="border-b border-slate-200 px-4 py-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Type de machine</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                Catalogue minier SANAD
              </p>
            </div>
            <span className="rounded bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-600">
              {MACHINE_TEMPLATES.length} modèles
            </span>
          </div>
          <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
            {MACHINE_TEMPLATES.map((item) => {
              const active = form.imageKey === item.imageKey;
              const image = getMachineImage(item.imageKey);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTemplate(item)}
                  className={`relative min-h-[108px] overflow-hidden rounded border text-left transition-colors ${
                    active
                      ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500"
                      : "border-slate-200 bg-slate-50 hover:border-blue-300"
                  }`}
                  title={item.description}
                >
                  <span className="relative block h-16 bg-[#edf3f8]">
                    {image ? (
                      <Image
                        src={image}
                        alt=""
                        fill
                        loading="eager"
                        sizes="180px"
                        className="object-contain px-2 py-1"
                      />
                    ) : null}
                  </span>
                  <span className="block truncate px-2 py-1.5 text-[10px] font-bold text-slate-800">
                    {item.label}
                  </span>
                  {active ? (
                    <span className="absolute right-1.5 top-1.5 flex size-5 items-center justify-center rounded-full bg-blue-700 text-white">
                      <Check className="size-3" aria-hidden="true" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </section>

        <section className="border-b border-slate-200 px-4 py-4">
          <h3 className="mb-3 text-xs font-bold text-slate-900">Identification</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={mode === "new" && form.quantity > 1 ? "Préfixe code" : "Code actif"}>
              <input
                value={form.code}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    code: event.target.value.toUpperCase(),
                  }))
                }
                maxLength={36}
                className={inputClassName}
              />
            </Field>
            <Field label="Nom équipement">
              <input
                value={form.name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, name: event.target.value }))
                }
                maxLength={150}
                className={inputClassName}
              />
            </Field>
            {mode === "new" ? (
              <Field label="Quantité">
                <div className="flex h-10 items-center overflow-hidden rounded border border-slate-300 bg-white">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        quantity: Math.max(1, current.quantity - 1),
                      }))
                    }
                    title="Réduire"
                    className="flex h-full w-10 items-center justify-center border-r border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <input
                    aria-label="Quantité"
                    type="number"
                    min={1}
                    max={50}
                    value={form.quantity}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        quantity: clamp(Number(event.target.value), 1, 50),
                      }))
                    }
                    className="h-full min-w-0 flex-1 border-0 text-center text-sm font-bold text-slate-900 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        quantity: Math.min(50, current.quantity + 1),
                      }))
                    }
                    title="Augmenter"
                    className="flex h-full w-10 items-center justify-center border-l border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </Field>
            ) : null}
            <Field label="Référence manuel">
              <input
                value={form.manualRef}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    manualRef: event.target.value,
                  }))
                }
                placeholder="Optionnel"
                maxLength={255}
                className={inputClassName}
              />
            </Field>
          </div>
          {mode === "new" && form.quantity > 1 ? (
            <p className="mt-3 rounded border border-blue-100 bg-blue-50 px-3 py-2 text-[11px] text-blue-800">
              {form.quantity} actifs seront créés avec les codes {form.code || "CODE"}_01 à {form.code || "CODE"}_{String(form.quantity).padStart(2, "0")}.
            </p>
          ) : null}
          {mode === "replace" ? (
            <div className="mt-3 space-y-3">
              <div className="rounded border border-blue-200 bg-blue-50 px-3 py-2 text-[11px] leading-5 text-blue-900">
                La position, les liaisons, les mesures historiques, les incidents et les documents restent attachés à cet actif. La configuration capteurs ci-dessous devient la configuration active.
              </div>
              <Field label="Motif du remplacement">
                <textarea
                  value={form.reason}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      reason: event.target.value,
                    }))
                  }
                  maxLength={500}
                  rows={3}
                  placeholder="Ex. remplacement mécanique planifié, changement de modèle…"
                  className="w-full resize-none rounded border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                />
              </Field>
            </div>
          ) : null}
        </section>

        <section className="px-4 py-4">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">Capteurs installés</h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {form.channels.length} canal(aux), seuils propres à cet actif
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <select
                  aria-label="Type de capteur à ajouter"
                  value={sensorToAdd}
                  onChange={(event) => setSensorToAdd(event.target.value)}
                  className="h-8 appearance-none rounded border border-slate-300 bg-white pl-2.5 pr-7 text-[11px] font-semibold text-slate-700 outline-none focus:border-blue-500"
                >
                  {SENSOR_CATALOGUE.map((sensor) => (
                    <option key={sensor.type} value={sensor.type}>
                      {sensor.label}
                    </option>
                  ))}
                  <option value="custom_sensor">Type personnalisé…</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-2 top-2.5 size-3 text-slate-400" />
              </div>
              <button
                type="button"
                onClick={addChannel}
                disabled={form.channels.length >= 30}
                className="flex h-8 items-center gap-1.5 rounded bg-blue-700 px-2.5 text-[11px] font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="size-3.5" /> Ajouter
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {form.channels.map((channel, index) => (
              <SensorRow
                key={`${channel.sensor_key}-${index}`}
                channel={channel}
                index={index}
                removable={form.channels.length > 1}
                onChange={(patch) => updateChannel(index, patch)}
                onRemove={() => removeChannel(index)}
              />
            ))}
          </div>
        </section>
      </div>

      <footer className="border-t border-slate-200 bg-slate-50 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        {error || validation ? (
          <div className="mb-2 flex items-start gap-2 text-[11px] font-semibold text-red-700">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
            <span>{error ?? validation}</span>
          </div>
        ) : null}
        <div className="flex items-center justify-between gap-2">
          {mode === "edit" && asset ? (
            <button
              type="button"
              disabled={pending}
              onClick={onDelete}
              className="flex h-9 items-center gap-1.5 rounded border border-red-200 bg-white px-3 text-xs font-bold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Trash2 className="size-3.5" />
              {deleting ? "Suppression…" : "Supprimer"}
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="h-9 rounded border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={Boolean(validation) || pending}
              className="flex h-9 min-w-28 items-center justify-center gap-2 rounded bg-blue-700 px-3 text-xs font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="size-3.5" />
              {pending && !deleting
                ? "Enregistrement…"
                : mode === "new"
                  ? "Créer"
                  : mode === "replace"
                    ? "Remplacer"
                  : "Enregistrer"}
            </button>
          </div>
        </div>
      </footer>
    </aside>
  );
}

function SensorRow({
  channel,
  index,
  removable,
  onChange,
  onRemove,
}: {
  channel: SensorChannelIn;
  index: number;
  removable: boolean;
  onChange: (patch: Partial<SensorChannelIn>) => void;
  onRemove: () => void;
}) {
  const presentation = getSensorPresentation(channel.sensor_type);
  const Icon = presentation.icon;
  return (
    <div className="rounded border border-slate-200 bg-slate-50 p-3">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex size-7 items-center justify-center rounded bg-white text-blue-700 ring-1 ring-slate-200">
          <Icon className="size-3.5" />
        </span>
        <input
          list={`sensor-types-${index}`}
          value={channel.sensor_type}
          onChange={(event) =>
            onChange({ sensor_type: normalizeKey(event.target.value) })
          }
          aria-label={`Type du capteur ${index + 1}`}
          className="h-8 min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 text-[11px] font-bold text-slate-800 outline-none focus:border-blue-500"
        />
        <datalist id={`sensor-types-${index}`}>
          {SENSOR_CATALOGUE.map((sensor) => (
            <option key={sensor.type} value={sensor.type}>
              {sensor.label}
            </option>
          ))}
        </datalist>
        <label className="flex h-8 items-center gap-1.5 rounded border border-slate-200 bg-white px-2 text-[10px] font-semibold text-slate-600">
          <input
            type="checkbox"
            checked={channel.enabled}
            onChange={(event) => onChange({ enabled: event.target.checked })}
            className="size-3.5 accent-blue-700"
          />
          Actif
        </label>
        <button
          type="button"
          onClick={onRemove}
          disabled={!removable}
          title="Retirer ce capteur"
          className="flex size-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-30"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <CompactField label="Identifiant">
          <input
            value={channel.sensor_key}
            onChange={(event) => onChange({ sensor_key: normalizeKey(event.target.value) })}
            className={compactInputClassName}
          />
        </CompactField>
        <CompactField label="Libellé">
          <input
            value={channel.label}
            onChange={(event) => onChange({ label: event.target.value })}
            className={compactInputClassName}
          />
        </CompactField>
        <CompactField label="Seuil bas">
          <input
            type="number"
            step="any"
            value={channel.normal_min}
            onChange={(event) => onChange({ normal_min: Number(event.target.value) })}
            className={compactInputClassName}
          />
        </CompactField>
        <CompactField label="Seuil haut">
          <input
            type="number"
            step="any"
            value={channel.normal_max}
            onChange={(event) => onChange({ normal_max: Number(event.target.value) })}
            className={compactInputClassName}
          />
        </CompactField>
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 text-[10px] text-slate-500">
        <span>Canal {index + 1}</span>
        <label className="flex items-center gap-1.5">
          Unité
          <input
            value={channel.unit}
            onChange={(event) => onChange({ unit: event.target.value })}
            maxLength={20}
            className="h-6 w-20 rounded border border-slate-300 bg-white px-2 font-mono text-[10px] font-bold text-slate-700 outline-none focus:border-blue-500"
          />
        </label>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-[11px] font-semibold text-slate-600">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function CompactField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-[9px] font-bold uppercase text-slate-500">
      <span className="mb-1 block">{label}</span>
      {children}
    </label>
  );
}

function makeInitialState(
  mode: EditorMode,
  template: MachineTemplate,
  asset?: AssetOut,
): FormState {
  if ((mode === "edit" || mode === "replace") && asset) {
    return {
      code: asset.code,
      name: asset.name,
      quantity: 1,
      assetType: asset.asset_type,
      imageKey: asset.image_key ?? template.imageKey,
      manualRef: asset.manual_ref ?? "",
      reason: "",
      channels: asset.sensor_channels.map((channel) => ({
        sensor_key: channel.sensor_key,
        sensor_type: channel.sensor_type,
        label: channel.label,
        unit: channel.unit,
        normal_min: channel.normal_min,
        normal_max: channel.normal_max,
        enabled: channel.enabled,
        sort_order: channel.sort_order,
      })),
    };
  }
  return {
    code: template.codePrefix,
    name: template.label,
    quantity: 1,
    assetType: template.assetType,
    imageKey: template.imageKey,
    manualRef: "",
    reason: "",
    channels: defaultChannels(template),
  };
}

function validateForm(form: FormState, mode: EditorMode): string | null {
  if (!/^[A-Z0-9_-]{2,36}$/.test(form.code.trim().toUpperCase())) {
    return "Le code doit contenir 2 à 36 caractères: lettres, chiffres, _ ou -.";
  }
  if (form.name.trim().length < 2) return "Le nom de la machine est requis.";
  if (mode === "replace" && form.reason.trim().length < 3) {
    return "Le motif du remplacement est requis pour la traçabilité.";
  }
  if (!form.channels.length) return "Ajoutez au moins un capteur.";
  const keys = form.channels.map((channel) => normalizeKey(channel.sensor_key));
  if (keys.some((key) => !/^[a-z0-9_]{2,80}$/.test(key))) {
    return "Chaque identifiant capteur doit contenir 2 à 80 lettres, chiffres ou _.";
  }
  if (new Set(keys).size !== keys.length) {
    return "Les identifiants capteurs doivent être uniques sur la machine.";
  }
  if (
    form.channels.some(
      (channel) => !/^[a-z0-9_]{2,40}$/.test(normalizeKey(channel.sensor_type)),
    )
  ) {
    return "Chaque type capteur doit contenir 2 à 40 lettres, chiffres ou _.";
  }
  if (form.channels.some((channel) => !channel.label.trim() || !channel.unit.trim())) {
    return "Chaque capteur doit avoir un libellé et une unité.";
  }
  if (
    form.channels.some(
      (channel) =>
        !Number.isFinite(channel.normal_min) ||
        !Number.isFinite(channel.normal_max) ||
        channel.normal_max <= channel.normal_min,
    )
  ) {
    return "Le seuil haut de chaque capteur doit être supérieur au seuil bas.";
  }
  return null;
}

function normalizeKey(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function clamp(value: number, minimum: number, maximum: number) {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, Math.round(value)));
}

const inputClassName =
  "h-10 w-full rounded border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none placeholder:text-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const compactInputClassName =
  "h-8 w-full min-w-0 rounded border border-slate-300 bg-white px-2 text-[11px] font-semibold normal-case text-slate-800 outline-none focus:border-blue-500";
