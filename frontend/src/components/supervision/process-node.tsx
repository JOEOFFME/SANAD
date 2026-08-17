"use client";

import Image from "next/image";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Factory } from "lucide-react";
import type { AssetOut, LiveReading } from "@/lib/api/types";
import { getMachineImage } from "@/lib/machine-images";

export interface ProcessNodeData extends Record<string, unknown> {
  asset: AssetOut;
  readings: Partial<Record<string, LiveReading>>;
  connected: boolean;
  editable: boolean;
}

export type ProcessFlowNode = Node<ProcessNodeData, "process">;

export function ProcessNode({ data, selected }: NodeProps<ProcessFlowNode>) {
  const { asset, readings, connected, editable } = data;
  const hasData = Object.keys(readings).length > 0;
  const alarm = Object.values(readings).some((reading) => reading?.anomaly);
  const cascadeRisk = Object.values(readings).some(
    (reading) => reading?.cascade_risk,
  );
  const silent = Object.values(readings).some((reading) => reading?.silent);
  const status = !connected
    ? "offline"
    : alarm
      ? "alarm"
      : silent
        ? "offline"
      : cascadeRisk
        ? "warning"
        : hasData
          ? "normal"
          : "waiting";
  const machineImage = getMachineImage(asset.image_key ?? asset.asset_type);

  const statusStyles = {
    normal: "border-emerald-500 bg-white shadow-[0_0_0_2px_rgba(16,185,129,0.12)]",
    warning: "border-amber-500 bg-amber-50 shadow-[0_0_0_2px_rgba(245,158,11,0.12)]",
    alarm: "border-red-500 bg-red-50 shadow-[0_0_0_2px_rgba(239,68,68,0.14)]",
    offline: "border-slate-400 bg-slate-50 opacity-80",
    waiting: "border-sky-400 bg-white",
  }[status];

  const indicatorStyles = {
    normal: "bg-emerald-500",
    warning: "bg-amber-500",
    alarm: "bg-red-500",
    offline: "bg-slate-400",
    waiting: "bg-sky-400",
  }[status];

  return (
    <article
      className={`h-[190px] w-[220px] overflow-hidden rounded-md border-[3px] ${statusStyles} ${
        selected ? "ring-2 ring-blue-600 ring-offset-2" : ""
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={editable}
        className={`!size-3 !border-2 !border-white !bg-blue-700 ${editable ? "!opacity-100" : "!opacity-0"}`}
      />
      <div className="absolute left-2 top-2 z-10 flex max-w-[calc(100%-16px)] items-center gap-2 rounded bg-white/90 px-2 py-1 shadow-sm backdrop-blur-sm">
        <span className={`size-2 rounded-full ${indicatorStyles}`} />
        <span className="truncate text-[10px] font-bold text-slate-800">{asset.name}</span>
      </div>

      <div className="relative h-full bg-[#edf3f8]">
        {machineImage ? (
          <Image
            src={machineImage}
            alt={`Illustration de ${asset.name}`}
            fill
            sizes="220px"
            className="object-contain px-5 py-4"
          />
        ) : (
          <div className="flex h-full items-center justify-center text-slate-300">
            <Factory className="size-12" aria-hidden="true" />
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={editable}
        className={`!size-3 !border-2 !border-white !bg-blue-700 ${editable ? "!opacity-100" : "!opacity-0"}`}
      />
    </article>
  );
}
