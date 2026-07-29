import { apiRequest } from "./client";
import type { IncidentIn, IncidentOut, IncidentUpdate } from "./types";

export const listIncidents = (filters?: {
  assetId?: number;
  resolved?: boolean;
  acknowledged?: boolean;
}): Promise<IncidentOut[]> => {
  const params = new URLSearchParams();
  if (filters?.assetId) params.set("asset_id", String(filters.assetId));
  if (filters?.resolved !== undefined) {
    params.set("resolved", String(filters.resolved));
  }
  if (filters?.acknowledged !== undefined) {
    params.set("acknowledged", String(filters.acknowledged));
  }
  const query = params.size ? `?${params}` : "";
  return apiRequest<IncidentOut[]>(`/incidents/${query}`);
};

export const createIncident = (payload: IncidentIn): Promise<IncidentOut> =>
  apiRequest<IncidentOut>("/incidents/", {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const updateIncident = (
  incidentId: number,
  payload: IncidentUpdate,
): Promise<IncidentOut> =>
  apiRequest<IncidentOut>(`/incidents/${incidentId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
