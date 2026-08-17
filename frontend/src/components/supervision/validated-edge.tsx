"use client";

import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from "@xyflow/react";
import { AlertTriangle } from "lucide-react";


interface ValidatedEdgeData extends Record<string, unknown> {
  compatible: boolean;
  validationMessage: string | null;
  relation: string;
}

export type ValidatedFlowEdge = Edge<ValidatedEdgeData, "validated">;

export function ValidatedEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  selected,
  data,
}: EdgeProps<ValidatedFlowEdge>) {
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
  });
  const compatible = data?.compatible !== false;
  const color = compatible ? (selected ? "#2563eb" : "#64748b") : "#d97706";

  return (
    <>
      <BaseEdge
        path={path}
        markerEnd={markerEnd}
        style={{ stroke: color, strokeWidth: selected ? 3 : 2 }}
      />
      {!compatible ? (
        <EdgeLabelRenderer>
          <span
            className="nodrag nopan absolute flex size-6 items-center justify-center rounded-full border border-amber-300 bg-white text-amber-700 shadow-sm"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            title={data?.validationMessage ?? "Liaison procédé incompatible"}
            aria-label={data?.validationMessage ?? "Liaison procédé incompatible"}
          >
            <AlertTriangle className="size-3.5" />
          </span>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}
