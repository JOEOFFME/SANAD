import { apiRequest } from "./client";
import type { DriftOverview, OperationsOverview } from "./types";

export const getOperationsOverview = (hours = 24): Promise<OperationsOverview> =>
  apiRequest<OperationsOverview>(`/analytics/overview?hours=${hours}`);

export const getDriftOverview = (forecastHours = 24): Promise<DriftOverview> =>
  apiRequest<DriftOverview>(
    `/analytics/drift?forecast_hours=${forecastHours}`,
    { cache: "no-store" },
  );
