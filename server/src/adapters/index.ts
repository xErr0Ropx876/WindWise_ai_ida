import { ElexonAdapter } from "./elexon.adapter.js";
import { IndiaEnergyAtlasAdapter } from "./indiaEnergyAtlasAdapter.js";
import { NlrIndiaWindAdapter } from "./nlrIndiaWindAdapter.js";
import { OpenMeteoAdapter } from "./openMeteoAdapter.js";
import { ThingSpeakAdapter } from "./thingspeakAdapter.js";
import { DataSourceAdapter } from "./types.js";

export * from "./types.js";
export * from "./httpClient.js";
export * from "./thingspeakAdapter.js";
export * from "./openMeteoAdapter.js";
export * from "./indiaEnergyAtlasAdapter.js";
export * from "./nlrIndiaWindAdapter.js";
export * from "./elexon.adapter.js";

export function createAdapterRegistry(): Map<string, DataSourceAdapter> {
  const adapters: DataSourceAdapter[] = [
    new ThingSpeakAdapter(),
    new OpenMeteoAdapter(),
    new IndiaEnergyAtlasAdapter(),
    new NlrIndiaWindAdapter(),
    new ElexonAdapter(),
  ];
  return new Map(adapters.map((a) => [a.getSourceMetadata().sourceId, a]));
}
