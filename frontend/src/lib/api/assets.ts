import { apiRequest } from "./client";
import type {
  AssetLayoutIn,
  AssetLayoutOut,
  AssetBulkCreateIn,
  AssetBulkCreateOut,
  AssetDeletionImpact,
  AssetLifecycleEvent,
  AssetOut,
  AssetReplacementIn,
  AssetReplacementOut,
  AssetUpdate,
  CascadeResponse,
  RelatedAsset,
  TopologyEdgeIn,
  TopologyEdgeOut,
} from "./types";

export const listAssets = (): Promise<AssetOut[]> =>
  apiRequest<AssetOut[]>("/assets");

export const createAssets = (
  payload: AssetBulkCreateIn,
): Promise<AssetBulkCreateOut> =>
  apiRequest<AssetBulkCreateOut>("/assets/bulk", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateAsset = (
  assetId: number,
  payload: AssetUpdate,
): Promise<AssetOut> =>
  apiRequest<AssetOut>(`/assets/${assetId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });

export const replaceAsset = (
  assetId: number,
  payload: AssetReplacementIn,
): Promise<AssetReplacementOut> =>
  apiRequest<AssetReplacementOut>(`/assets/${assetId}/replace`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const getAssetDeletionImpact = (
  assetId: number,
): Promise<AssetDeletionImpact> =>
  apiRequest<AssetDeletionImpact>(`/assets/${assetId}/deletion-impact`);

export const listAssetLifecycle = (
  assetId: number,
): Promise<AssetLifecycleEvent[]> =>
  apiRequest<AssetLifecycleEvent[]>(`/assets/${assetId}/lifecycle`);

export const deleteAsset = (
  assetId: number,
  confirmationCode: string,
  reason: string,
): Promise<void> => {
  const query = new URLSearchParams({
    confirmation_code: confirmationCode,
    reason,
  });
  return apiRequest<void>(`/assets/${assetId}?${query.toString()}`, {
    method: "DELETE",
  });
};

export const listTopology = (): Promise<TopologyEdgeOut[]> =>
  apiRequest<TopologyEdgeOut[]>("/assets/topology");

export const createTopologyEdge = (
  edge: TopologyEdgeIn,
): Promise<TopologyEdgeOut> =>
  apiRequest<TopologyEdgeOut>("/assets/topology", {
    method: "POST",
    body: JSON.stringify(edge),
  });

export const deleteTopologyEdge = (edgeId: number): Promise<void> =>
  apiRequest<void>(`/assets/topology/${edgeId}`, { method: "DELETE" });

export const getAssetLayout = (): Promise<AssetLayoutOut[]> =>
  apiRequest<AssetLayoutOut[]>("/assets/layout");

export const saveAssetLayout = (
  items: AssetLayoutIn[],
): Promise<AssetLayoutOut[]> =>
  apiRequest<AssetLayoutOut[]>("/assets/layout", {
    method: "PUT",
    body: JSON.stringify({ items }),
  });

export const getDownstreamAssets = (
  assetId: number,
  hops = 1,
): Promise<RelatedAsset[]> =>
  apiRequest<RelatedAsset[]>(`/assets/${assetId}/downstream?hops=${hops}`);

export const getUpstreamAssets = (
  assetId: number,
  hops = 1,
): Promise<RelatedAsset[]> =>
  apiRequest<RelatedAsset[]>(`/assets/${assetId}/upstream?hops=${hops}`);

export const getAssetCascade = (assetId: number): Promise<CascadeResponse> =>
  apiRequest<CascadeResponse>(`/assets/${assetId}/cascade`);
