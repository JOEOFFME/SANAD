import { apiRequest } from "./client";
import type { HealthResponse, ReadinessResponse } from "./types";

export const getHealth = (): Promise<HealthResponse> =>
  apiRequest<HealthResponse>("/health", { cache: "no-store" });

export const getReadiness = (): Promise<ReadinessResponse> =>
  apiRequest<ReadinessResponse>("/ready", { cache: "no-store" });
