import { apiRequest } from "./client";
import type { OperationsOverview } from "./types";

export const getOperationsOverview = (hours = 24): Promise<OperationsOverview> =>
  apiRequest<OperationsOverview>(`/analytics/overview?hours=${hours}`);
