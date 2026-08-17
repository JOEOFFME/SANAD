import { apiRequest } from "./client";
import type { AgentMemory, AgentRun, AgentStatus } from "./types";


interface AgentRunFilters {
  assetId?: number;
  status?: string;
  limit?: number;
}


export const getAgentStatus = (): Promise<AgentStatus> =>
  apiRequest<AgentStatus>("/agent/status");

export const listAgentRuns = ({
  assetId,
  status,
  limit = 30,
}: AgentRunFilters = {}): Promise<AgentRun[]> => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (assetId !== undefined) params.set("asset_id", String(assetId));
  if (status) params.set("status", status);
  return apiRequest<AgentRun[]>(`/agent/runs?${params.toString()}`);
};

export const getAgentRun = (runId: number): Promise<AgentRun> =>
  apiRequest<AgentRun>(`/agent/runs/${runId}`);

export const requestAgentRun = (
  assetId: number,
  query?: string,
): Promise<AgentRun> =>
  apiRequest<AgentRun>("/agent/runs", {
    method: "POST",
    body: JSON.stringify({ asset_id: assetId, query: query || null }),
  });

export const listAgentMemories = (
  assetId?: number,
  limit = 30,
): Promise<AgentMemory[]> => {
  const params = new URLSearchParams({ limit: String(limit) });
  if (assetId !== undefined) params.set("asset_id", String(assetId));
  return apiRequest<AgentMemory[]>(`/agent/memories?${params.toString()}`);
};
