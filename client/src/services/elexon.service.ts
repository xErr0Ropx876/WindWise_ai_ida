import { apiRequest } from "./apiClient";
import {
  ElexonCurrentResponse,
  ElexonFuelRecord,
  ElexonStatusResponse,
  ElexonWindResponse,
} from "../types/energy.types";

export const elexonService = {
  getCurrent: (refresh = false) =>
    apiRequest<ElexonCurrentResponse>(
      `/api/energy/elexon/current${refresh ? "?refresh=true" : ""}`
    ),
  getHistory: (fuelType?: string) => {
    const q = new URLSearchParams();
    if (fuelType) q.set("fuelType", fuelType);
    const qs = q.toString();
    return apiRequest<{ records: ElexonFuelRecord[]; message?: string | null }>(
      `/api/energy/elexon/history${qs ? `?${qs}` : ""}`
    );
  },
  getWind: () => apiRequest<ElexonWindResponse>("/api/energy/elexon/wind"),
  getStatus: () => apiRequest<ElexonStatusResponse>("/api/energy/elexon/status"),
  getFuelComparison: () =>
    apiRequest<{ fuels: ElexonFuelRecord[]; retrievedAt?: string; message?: string }>(
      "/api/energy/elexon/fuel-comparison"
    ),
  syncNow: () =>
    apiRequest<Record<string, unknown>>("/api/energy/elexon/sync", { method: "POST" }),
};
