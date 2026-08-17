"use client";

import Image from "next/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
  type ReactFlowInstance,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import {
  Eye,
  EyeOff,
  LayoutDashboard,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  Plus,
  Replace,
  Save,
  Trash2,
  Unlink,
} from "lucide-react";
import { useEffect, useMemo, useState, type DragEvent } from "react";
import {
  createAssets,
  createTopologyEdge,
  deleteAsset,
  deleteTopologyEdge,
  getAssetDeletionImpact,
  getAssetLayout,
  replaceAsset,
  saveAssetLayout,
  updateAsset,
} from "@/lib/api/assets";
import type {
  AssetBulkCreateIn,
  AssetDeletionImpact,
  AssetLayoutIn,
  AssetOut,
  AssetReplacementIn,
  AssetUpdate,
  TopologyEdgeOut,
} from "@/lib/api/types";
import {
  MACHINE_TEMPLATES,
  type MachineTemplate,
} from "@/lib/machine-catalogue";
import { getMachineImage } from "@/lib/machine-images";
import type { LatestReadings } from "@/lib/telemetry";
import { useAuthStore } from "@/stores/auth-store";
import { AssetDeleteDialog } from "./asset-delete-dialog";
import { MachineEditor } from "./machine-editor";
import { ProcessNode, type ProcessFlowNode } from "./process-node";
import {
  ValidatedEdge,
  type ValidatedFlowEdge,
} from "./validated-edge";

export type TopologyLink = TopologyEdgeOut;

interface ProcessFlowProps {
  assets: AssetOut[];
  links: TopologyLink[];
  readings: LatestReadings;
  connected: boolean;
  onSelectAsset: (assetId: number | null) => void;
}

type EditorState =
  | {
      mode: "new";
      template: MachineTemplate;
      position?: { x: number; y: number };
    }
  | { mode: "edit"; asset: AssetOut }
  | { mode: "replace"; asset: AssetOut }
  | null;

const nodeTypes: NodeTypes = { process: ProcessNode };
const edgeTypes: EdgeTypes = { validated: ValidatedEdge };

function buildPositions(assets: AssetOut[], links: TopologyLink[]) {
  const levels = new Map(assets.map((asset) => [asset.id, 0]));

  for (let iteration = 0; iteration < assets.length; iteration += 1) {
    for (const link of links.filter((item) => item.compatible)) {
      const nextLevel = (levels.get(link.from_asset_id) ?? 0) + 1;
      levels.set(
        link.to_asset_id,
        Math.max(levels.get(link.to_asset_id) ?? 0, nextLevel),
      );
    }
  }

  const byLevel = new Map<number, AssetOut[]>();
  for (const asset of assets) {
    const level = Math.min(levels.get(asset.id) ?? 0, assets.length);
    byLevel.set(level, [...(byLevel.get(level) ?? []), asset]);
  }

  const positions = new Map<number, { x: number; y: number }>();
  for (const [level, levelAssets] of byLevel) {
    const sorted = [...levelAssets].sort((left, right) => left.id - right.id);
    sorted.forEach((asset, index) => {
      positions.set(asset.id, {
        x: level * 285,
        y: 250 + (index - (sorted.length - 1) / 2) * 295,
      });
    });
  }
  return positions;
}

export function ProcessFlow(props: ProcessFlowProps) {
  const user = useAuthStore((state) => state.user);
  const canEdit = user?.role === "admin";
  const [editing, setEditing] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [editor, setEditor] = useState<EditorState>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AssetOut | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [flow, setFlow] = useState<ReactFlowInstance<
    ProcessFlowNode,
    ValidatedFlowEdge
  > | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<ProcessFlowNode>([]);
  const [edges, setEdges, onEdgesChange] =
    useEdgesState<ValidatedFlowEdge>([]);
  const queryClient = useQueryClient();

  const layoutQuery = useQuery({
    queryKey: ["asset-layout"],
    queryFn: getAssetLayout,
  });

  const deletionImpactQuery = useQuery<AssetDeletionImpact>({
    queryKey: ["asset-deletion-impact", deleteTarget?.id],
    queryFn: () => getAssetDeletionImpact(deleteTarget!.id),
    enabled: deleteTarget !== null,
  });

  const saveMutation = useMutation({
    mutationFn: saveAssetLayout,
    onSuccess: (saved) => {
      queryClient.setQueryData(["asset-layout"], saved);
      setDirty(false);
      setMessage("Mise en page enregistrée.");
    },
    onError: (error) => setMessage(error.message),
  });

  const createAssetMutation = useMutation({
    mutationFn: createAssets,
    onSuccess: (result) => {
      queryClient.setQueryData<AssetOut[]>(["assets"], (current = []) => [
        ...current,
        ...result.assets,
      ]);
      queryClient.setQueryData(["asset-layout"], (current: unknown) => {
        const layouts = Array.isArray(current) ? current : [];
        return [...layouts, ...result.layouts];
      });
      setEditor(null);
      setEditorError(null);
      setEditing(true);
      setMessage(
        result.assets.length === 1
          ? `${result.assets[0]?.code} ajouté à la ligne.`
          : `${result.assets.length} équipements ajoutés à la ligne.`,
      );
      requestAnimationFrame(() =>
        void flow?.fitView({ padding: 0.13, maxZoom: 1 }),
      );
    },
    onError: (error) => setEditorError(error.message),
  });

  const updateAssetMutation = useMutation({
    mutationFn: ({ assetId, payload }: { assetId: number; payload: AssetUpdate }) =>
      updateAsset(assetId, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData<AssetOut[]>(["assets"], (current = []) =>
        current.map((asset) => (asset.id === updated.id ? updated : asset)),
      );
      setEditor(null);
      setEditorError(null);
      setMessage(`${updated.code} et ses capteurs ont été mis à jour.`);
    },
    onError: (error) => setEditorError(error.message),
  });

  const replaceAssetMutation = useMutation({
    mutationFn: ({
      assetId,
      payload,
    }: {
      assetId: number;
      payload: AssetReplacementIn;
    }) => replaceAsset(assetId, payload),
    onSuccess: (result) => {
      queryClient.setQueryData<AssetOut[]>(["assets"], (current = []) =>
        current.map((asset) =>
          asset.id === result.asset.id ? result.asset : asset,
        ),
      );
      setEditor(null);
      setEditorError(null);
      setMessage(
        `${result.asset.code} remplacé; ${result.preserved.sensor_readings.toLocaleString("fr-FR")} mesures et ${result.preserved.topology_edges} liaison(s) conservées.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["agent"] });
    },
    onError: (error) => setEditorError(error.message),
  });

  const deleteAssetMutation = useMutation({
    mutationFn: ({
      assetId,
      code,
      reason,
    }: {
      assetId: number;
      code: string;
      reason: string;
    }) => deleteAsset(assetId, code, reason),
    onSuccess: (_, variables) => {
      const assetId = variables.assetId;
      const deletedAsset = props.assets.find((asset) => asset.id === assetId);
      queryClient.setQueryData<AssetOut[]>(["assets"], (current = []) =>
        current.filter((asset) => asset.id !== assetId),
      );
      queryClient.setQueryData<TopologyLink[]>(["topology"], (current = []) =>
        current.filter(
          (edge) =>
            edge.from_asset_id !== assetId && edge.to_asset_id !== assetId,
        ),
      );
      queryClient.setQueryData<AssetLayoutIn[]>(
        ["asset-layout"],
        (current = []) => current.filter((layout) => layout.asset_id !== assetId),
      );
      setNodes((current) =>
        current.filter((node) => node.id !== String(assetId)),
      );
      setEdges((current) =>
        current.filter(
          (edge) =>
            edge.source !== String(assetId) && edge.target !== String(assetId),
        ),
      );
      setSelectedNodeId(null);
      setSelectedEdgeId(null);
      setEditor(null);
      setDeleteTarget(null);
      setEditorError(null);
      setMessage(`${deletedAsset?.code ?? "Équipement"} supprimé de la ligne.`);
      void queryClient.invalidateQueries({ queryKey: ["incidents"] });
      void queryClient.invalidateQueries({ queryKey: ["anomalies"] });
      void queryClient.invalidateQueries({ queryKey: ["analytics"] });
      void queryClient.invalidateQueries({ queryKey: ["agent"] });
    },
    onError: (error) => setEditorError(error.message),
  });

  const connectMutation = useMutation({
    mutationFn: createTopologyEdge,
    onSuccess: (edge) => {
      queryClient.setQueryData<TopologyLink[]>(["topology"], (current = []) => [
        ...current,
        edge,
      ]);
      setMessage(
        edge.compatible
          ? "Liaison procédé créée."
          : edge.validation_message ?? "Liaison créée avec un avertissement.",
      );
    },
    onError: (error) => setMessage(error.message),
  });

  const unlinkMutation = useMutation({
    mutationFn: deleteTopologyEdge,
    onSuccess: (_, edgeId) => {
      queryClient.setQueryData<TopologyLink[]>(["topology"], (current = []) =>
        current.filter((edge) => edge.id !== edgeId),
      );
      setSelectedEdgeId(null);
      setMessage("Liaison supprimée.");
    },
    onError: (error) => setMessage(error.message),
  });

  const automaticPositions = useMemo(
    () => buildPositions(props.assets, props.links),
    [props.assets, props.links],
  );

  useEffect(() => {
    if (initialized || !layoutQuery.isFetched) return;
    const saved = new Map(
      (layoutQuery.data ?? []).map((item) => [item.asset_id, item]),
    );
    setNodes(
      props.assets.map((asset) => {
        const layout = saved.get(asset.id);
        return makeNode(
          asset,
          layout ?? {
            ...(automaticPositions.get(asset.id) ?? { x: 0, y: 0 }),
            visible: true,
          },
          props.readings,
          props.connected,
          false,
        );
      }),
    );
    setInitialized(true);
  }, [
    automaticPositions,
    initialized,
    layoutQuery.data,
    layoutQuery.isFetched,
    props.assets,
    props.connected,
    props.readings,
    setNodes,
  ]);

  useEffect(() => {
    if (!initialized) return;
    const assetsById = new Map(props.assets.map((asset) => [asset.id, asset]));
    setNodes((current) => {
      const known = new Set(current.map((node) => Number(node.id)));
      const updated: ProcessFlowNode[] = current
        .filter((node) => assetsById.has(Number(node.id)))
        .map((node) => {
          const asset = assetsById.get(Number(node.id)) as AssetOut;
          return {
            ...node,
            data: {
              asset,
              readings: props.readings.get(asset.id) ?? {},
              connected: props.connected,
              editable: editing,
            },
            draggable: editing,
            selectable: true,
          };
        });
      for (const asset of props.assets) {
        if (!known.has(asset.id)) {
          updated.push(
            makeNode(
              asset,
              {
                ...(automaticPositions.get(asset.id) ?? { x: 0, y: 0 }),
                visible: true,
              },
              props.readings,
              props.connected,
              editing,
            ),
          );
        }
      }
      return updated;
    });
  }, [
    automaticPositions,
    editing,
    initialized,
    props.assets,
    props.connected,
    props.readings,
    setNodes,
  ]);

  useEffect(() => {
    setEdges(
      props.links.map((link) => ({
        id: String(link.id),
        source: String(link.from_asset_id),
        target: String(link.to_asset_id),
        type: "validated",
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: link.compatible ? "#64748b" : "#d97706",
        },
        animated: props.connected && link.compatible,
        selectable: editing,
        data: {
          compatible: link.compatible,
          validationMessage: link.validation_message,
          relation: link.relation,
        },
      })),
    );
  }, [editing, props.connected, props.links, setEdges]);

  const hiddenAssets = nodes
    .filter((node) => node.hidden)
    .map((node) => node.data.asset)
    .sort((left, right) => left.id - right.id);

  function setEditMode(value: boolean) {
    setEditing(value && canEdit);
    setMessage(null);
    setEditor(null);
    setEditorError(null);
    setSelectedEdgeId(null);
  }

  function openNewMachine(
    template: MachineTemplate = MACHINE_TEMPLATES[0]!,
    position?: { x: number; y: number },
  ) {
    if (!canEdit) return;
    setEditing(true);
    setEditorError(null);
    setEditor({ mode: "new", template, position });
  }

  function openSelectedMachine() {
    if (!canEdit) return;
    const asset = nodes.find((node) => node.id === selectedNodeId)?.data.asset;
    if (!asset) {
      setMessage("Sélectionnez d’abord une machine sur le synoptique.");
      return;
    }
    setEditorError(null);
    setEditor({ mode: "edit", asset });
  }

  function replaceSelectedMachine() {
    if (!canEdit) return;
    const asset = nodes.find((node) => node.id === selectedNodeId)?.data.asset;
    if (!asset) {
      setMessage("Sélectionnez d’abord une machine à remplacer.");
      return;
    }
    setEditorError(null);
    setEditor({ mode: "replace", asset });
  }

  function requestSelectedMachineDeletion() {
    if (!canEdit) return;
    const asset = nodes.find((node) => node.id === selectedNodeId)?.data.asset;
    if (!asset) {
      setMessage("Sélectionnez d’abord une machine à supprimer.");
      return;
    }
    deleteAssetMutation.reset();
    setDeleteTarget(asset);
  }

  function autoLayout() {
    setNodes((current) =>
      current.map((node) => ({
        ...node,
        position:
          automaticPositions.get(Number(node.id)) ?? node.position,
      })),
    );
    setDirty(true);
    requestAnimationFrame(() => void flow?.fitView({ padding: 0.13, maxZoom: 1 }));
  }

  function showAsset(assetId: number, position?: { x: number; y: number }) {
    setNodes((current) =>
      current.map((node) =>
        Number(node.id) === assetId
          ? {
              ...node,
              hidden: false,
              position: position ?? node.position,
            }
          : node,
      ),
    );
    setDirty(true);
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    const templateId = event.dataTransfer.getData("application/sanad-template");
    if (templateId && flow) {
      const template = MACHINE_TEMPLATES.find((item) => item.id === templateId);
      if (template) {
        openNewMachine(
          template,
          flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }),
        );
      }
      return;
    }
    const assetId = Number(
      event.dataTransfer.getData("application/sanad-asset"),
    );
    if (!assetId || !flow) return;
    showAsset(assetId, flow.screenToFlowPosition({ x: event.clientX, y: event.clientY }));
  }

  function onConnect(connection: Connection) {
    if (!editing || !connection.source || !connection.target) return;
    connectMutation.mutate({
      from_asset_id: Number(connection.source),
      to_asset_id: Number(connection.target),
      relation: "feeds_into",
    });
  }

  function saveLayout() {
    const items: AssetLayoutIn[] = nodes.map((node) => ({
      asset_id: Number(node.id),
      x: node.position.x,
      y: node.position.y,
      visible: !node.hidden,
    }));
    saveMutation.mutate(items);
  }

  function hideSelectedNode() {
    if (!selectedNodeId) return;
    setNodes((current) =>
      current.map((node) =>
        node.id === selectedNodeId ? { ...node, hidden: true } : node,
      ),
    );
    setSelectedNodeId(null);
    setDirty(true);
  }

  function unlinkSelectedEdge() {
    if (selectedEdgeId) unlinkMutation.mutate(Number(selectedEdgeId));
  }

  function createMachine(payload: AssetBulkCreateIn) {
    const position =
      editor?.mode === "new" && editor.position
        ? editor.position
        : flow?.screenToFlowPosition({
            x: Math.round(window.innerWidth * 0.48),
            y: Math.round(window.innerHeight * 0.48),
          });
    createAssetMutation.mutate({
      ...payload,
      x: position?.x ?? payload.x,
      y: position?.y ?? payload.y,
    });
  }

  function updateSelectedMachine(payload: AssetUpdate) {
    if (editor?.mode !== "edit") return;
    updateAssetMutation.mutate({ assetId: editor.asset.id, payload });
  }

  return (
    <div className="flex h-[680px] min-h-[560px] w-full bg-[#eef2f4]">
      {editing ? (
        <aside
          data-testid="machine-catalogue"
          className="z-10 hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white/95 md:flex"
        >
          <div className="border-b border-slate-200 px-3 py-3">
            <p className="text-xs font-bold text-slate-900">Catalogue machines</p>
            <p className="mt-0.5 text-[10px] text-slate-500">
              Glisser ou cliquer pour configurer
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="space-y-1.5 p-2">
              {MACHINE_TEMPLATES.map((template) => {
                const image = getMachineImage(template.imageKey);
                return (
                  <button
                    key={template.id}
                    data-testid="machine-template"
                    type="button"
                    draggable
                    onDragStart={(event) =>
                      event.dataTransfer.setData(
                        "application/sanad-template",
                        template.id,
                      )
                    }
                    onClick={() => openNewMachine(template)}
                    className="flex min-h-14 w-full cursor-grab items-center gap-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-50 pr-2 text-left hover:border-blue-300 hover:bg-blue-50"
                    title={template.description}
                  >
                    <span className="relative h-14 w-16 shrink-0 bg-[#edf3f8]">
                      {image ? (
                        <Image
                          src={image}
                          alt=""
                          fill
                          loading="eager"
                          sizes="64px"
                          className="object-contain p-1"
                        />
                      ) : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[9px] font-bold uppercase text-blue-700">
                        {template.family}
                      </span>
                      <span className="block truncate text-[11px] font-semibold text-slate-800">
                        {template.label}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {hiddenAssets.length ? (
              <div className="border-t border-slate-200 p-2">
                <p className="mb-2 px-1 text-[10px] font-bold uppercase text-slate-500">
                  Retirés du synoptique
                </p>
                <div className="space-y-1.5">
                  {hiddenAssets.map((asset) => (
                <button
                  key={asset.id}
                  data-testid="hidden-asset"
                  type="button"
                  draggable
                  onDragStart={(event) =>
                    event.dataTransfer.setData(
                      "application/sanad-asset",
                      String(asset.id),
                    )
                  }
                  onClick={() => showAsset(asset.id)}
                  className="flex min-h-12 w-full cursor-grab items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 text-left hover:border-blue-300 hover:bg-blue-50"
                >
                  <Eye className="size-3.5 shrink-0 text-blue-700" />
                  <span className="min-w-0">
                    <span className="block truncate text-[10px] font-bold text-slate-500">
                      {asset.code}
                    </span>
                    <span className="block truncate text-xs font-semibold text-slate-800">
                      {asset.name}
                    </span>
                  </span>
                </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </aside>
      ) : null}

      <div
        className="relative min-w-0 flex-1"
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
      >
        <div className="absolute inset-x-0 top-0 z-10 flex min-h-12 flex-nowrap items-center gap-2 overflow-x-auto border-b border-slate-200 bg-white/90 px-3 py-1.5 shadow-sm backdrop-blur-xl">
          <div className="mr-1 hidden min-w-0 items-center gap-2 border-r border-slate-200 pr-3 min-[1800px]:flex">
            <span className="size-2 rounded-full bg-blue-600" />
            <span className="truncate text-[11px] font-bold text-slate-900">
              Ligne de concassage
            </span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[8px] font-bold text-slate-500">
              DÉFAUT
            </span>
          </div>
          <div className="flex h-8 items-center rounded-lg bg-slate-100 p-0.5 ring-1 ring-inset ring-slate-200">
            <button
              type="button"
              onClick={() => setEditMode(false)}
              className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] font-bold ${
                !editing ? "bg-white text-slate-950 shadow-sm" : "text-slate-500"
              }`}
            >
              <Eye className="size-3.5" />
              Exploitation
            </button>
            {canEdit ? (
              <button
                type="button"
                onClick={() => setEditMode(true)}
                className={`flex h-7 items-center gap-1.5 rounded px-2 text-[11px] font-bold ${
                  editing ? "bg-white text-blue-800 shadow-sm" : "text-slate-500"
                }`}
              >
                <Link2 className="size-3.5" />
                Éditer flux
              </button>
            ) : (
              <span className="flex h-7 items-center gap-1 px-2 text-[10px] font-semibold text-slate-400">
                <LockKeyhole className="size-3" /> Lecture seule
              </span>
            )}
          </div>

          {canEdit ? (
            <>
              <ToolbarButton
                icon={Plus}
                label="Nouveau"
                onClick={() => openNewMachine()}
                primary
              />
              <ToolbarButton
                icon={Pencil}
                label="Modifier"
                onClick={openSelectedMachine}
                disabled={!selectedNodeId}
              />
              <ToolbarButton
                icon={Replace}
                label="Remplacer"
                onClick={replaceSelectedMachine}
                disabled={!selectedNodeId}
              />
              <ToolbarButton
                icon={Trash2}
                label="Supprimer"
                onClick={requestSelectedMachineDeletion}
                disabled={!selectedNodeId}
                danger
              />
            </>
          ) : null}

          {editing ? (
            <>
              <ToolbarButton
                icon={LayoutDashboard}
                label="Réorganiser"
                onClick={autoLayout}
                compact
              />
              <ToolbarButton
                icon={EyeOff}
                label="Retirer"
                onClick={hideSelectedNode}
                disabled={!selectedNodeId}
                compact
              />
              <ToolbarButton
                icon={Unlink}
                label="Délier"
                onClick={unlinkSelectedEdge}
                disabled={!selectedEdgeId || unlinkMutation.isPending}
                compact
              />
              <ToolbarButton
                icon={saveMutation.isPending ? LoaderCircle : Save}
                label="Enregistrer"
                onClick={saveLayout}
                disabled={!dirty || saveMutation.isPending}
                primary
                spinning={saveMutation.isPending}
                compact
              />
            </>
          ) : null}

          {message ? (
            <p className="ml-auto max-w-sm truncate text-[10px] font-semibold text-slate-600" title={message}>
              {message}
            </p>
          ) : (
            <p className="ml-auto hidden text-[10px] font-semibold text-slate-400 sm:block">
              {editing
                ? "Relier les poignées latérales des équipements"
                : `${props.links.length} liaisons procédé`}
            </p>
          )}
        </div>

        <ReactFlow<ProcessFlowNode, ValidatedFlowEdge>
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onInit={setFlow}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStop={() => setDirty(true)}
          onConnect={onConnect}
          onSelectionChange={({ nodes: selectedNodes, edges: selectedEdges }) => {
            const nextNodeId = selectedNodes[0]?.id ?? null;
            setSelectedNodeId(nextNodeId);
            setSelectedEdgeId(selectedEdges[0]?.id ?? null);
            props.onSelectAsset(nextNodeId ? Number(nextNodeId) : null);
          }}
          fitView
          fitViewOptions={{ padding: 0.13, maxZoom: 1 }}
          minZoom={0.25}
          maxZoom={1.6}
          nodesDraggable={editing}
          nodesConnectable={editing}
          elementsSelectable
          deleteKeyCode={null}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Lines}
            gap={24}
            size={1}
            color="#d9e0e5"
          />
          <Controls
            position="bottom-left"
            showInteractive={false}
            className="!overflow-hidden !rounded-lg !border !border-slate-300 !shadow-sm"
          />
        </ReactFlow>

        {editor ? (
          <MachineEditor
            mode={editor.mode}
            template={editor.mode === "new" ? editor.template : undefined}
            asset={editor.mode !== "new" ? editor.asset : undefined}
            pending={
              editor.mode === "new"
                ? createAssetMutation.isPending
                : editor.mode === "replace"
                  ? replaceAssetMutation.isPending
                  : updateAssetMutation.isPending || deleteAssetMutation.isPending
            }
            deleting={deleteAssetMutation.isPending}
            error={editorError}
            onClose={() => {
              setEditor(null);
              setEditorError(null);
            }}
            onCreate={createMachine}
            onUpdate={updateSelectedMachine}
            onReplace={(payload) => {
              if (editor.mode === "replace") {
                replaceAssetMutation.mutate({
                  assetId: editor.asset.id,
                  payload,
                });
              }
            }}
            onDelete={() => {
              if (editor.mode === "edit") {
                deleteAssetMutation.reset();
                setDeleteTarget(editor.asset);
              }
            }}
          />
        ) : null}

        {deleteTarget ? (
          <AssetDeleteDialog
            asset={deleteTarget}
            impact={deletionImpactQuery.data}
            loading={deletionImpactQuery.isPending}
            pending={deleteAssetMutation.isPending}
            error={
              deleteAssetMutation.error?.message ??
              deletionImpactQuery.error?.message ??
              null
            }
            onClose={() => {
              if (!deleteAssetMutation.isPending) setDeleteTarget(null);
            }}
            onConfirm={(reason) =>
              deleteAssetMutation.mutate({
                assetId: deleteTarget.id,
                code: deleteTarget.code,
                reason,
              })
            }
          />
        ) : null}
      </div>
    </div>
  );
}

function makeNode(
  asset: AssetOut,
  layout: Pick<AssetLayoutIn, "x" | "y" | "visible">,
  readings: LatestReadings,
  connected: boolean,
  editable: boolean,
): ProcessFlowNode {
  return {
    id: String(asset.id),
    type: "process",
    position: { x: layout.x, y: layout.y },
    hidden: !layout.visible,
    data: {
      asset,
      readings: readings.get(asset.id) ?? {},
      connected,
      editable,
    },
    draggable: editable,
    selectable: true,
  };
}

interface ToolbarButtonProps {
  icon: typeof Save;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  spinning?: boolean;
  compact?: boolean;
  danger?: boolean;
}

function ToolbarButton({
  icon: Icon,
  label,
  onClick,
  disabled = false,
  primary = false,
  spinning = false,
  compact = false,
  danger = false,
}: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`flex h-8 items-center gap-1.5 rounded px-2 text-[11px] font-bold disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? "bg-blue-700 text-white hover:bg-blue-800"
          : danger
            ? "border border-red-200 bg-white text-red-700 hover:bg-red-50"
          : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
      }`}
    >
      <Icon className={`size-3.5 ${spinning ? "animate-spin" : ""}`} />
      <span className={compact ? "sr-only" : "hidden sm:inline"}>{label}</span>
    </button>
  );
}
