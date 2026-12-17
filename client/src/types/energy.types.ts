import { SourceClassification } from "./api";

export interface ElexonFuelRecord {
  _id?: string;
  provider: string;
  region: string;
  sourceType: SourceClassification;
  dataCategory: string;
  recordKind: "CURRENT_SNAPSHOT" | "HISTORICAL_SUMMARY";
  dataset: string;
  fuelType: string;
  currentUsage?: number;
  currentPercentage?: number;
  halfHourUsage?: number;
  halfHourPercentage?: number;
  twentyFourHourUsage?: number;
  twentyFourHourPercentage?: number;
  generationMw?: number;
  settlementPeriod?: number;
  unit: string;
  observationTimestamp: string | null;
  retrievedAt: string;
}

export interface ElexonCurrentResponse {
  provider: string;
  region: string;
  sourceType: SourceClassification;
  dataCategory: string;
  isCached?: boolean;
  cacheWarning?: string;
  freshnessStatus?: "LIVE" | "STALE" | "UNKNOWN";
  retrievedAt?: string;
  latestObservationAt?: string | null;
  count?: number;
  message?: string;
  records: ElexonFuelRecord[];
}

export interface ElexonWindResponse {
  provider: string;
  region: string;
  sourceType: SourceClassification;
  currentWind: ElexonFuelRecord | null;
  latestObservationAt: string | null;
  historyCount: number;
  history: ElexonFuelRecord[];
  message?: string | null;
}

export interface ElexonStatusResponse {
  provider: string;
  region: string;
  sourceType: SourceClassification;
  connectionStatus: string;
  lastSyncAt: string | null;
  latestObservationAt: string | null;
  freshnessStatus: string;
  lastError: string | null;
  available: boolean;
}
