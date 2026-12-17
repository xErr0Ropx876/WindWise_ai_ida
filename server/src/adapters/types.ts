import { SourceClassification } from "../types/sourceTypes.js";

export interface SourceMetadata {
  sourceId: string;
  name: string;
  provider: string;
  sourceClassification: SourceClassification;
  endpointUrl: string;
  authType: "none" | "api_key" | "token" | "local_archive";
  requestQuota: string;
  availableVariables: string[];
  license: string;
  notes: string;
}

export interface AuthCheckResult {
  authenticated: boolean;
  status: "CONNECTED" | "UNCONFIGURED" | "ERROR";
  message?: string;
}

export interface FetchOptions {
  since?: Date;
  start?: Date;
  end?: Date;
  latitude?: number;
  longitude?: number;
  locationId?: string;
  limit?: number;
  domainEic?: string;
}

export interface AdapterValidationResult<TNormalized> {
  valid: boolean;
  records: TNormalized[];
  rejectedCount: number;
  errors: string[];
  latestObservationAt?: Date;
  freshnessStatus: "LIVE" | "STALE" | "HISTORICAL" | "FORECAST" | "UNKNOWN";
}

export interface AdapterStatusReport {
  sourceId: string;
  connectionStatus: "CONNECTED" | "STALE" | "UNCONFIGURED" | "UNAVAILABLE" | "ERROR";
  freshnessStatus: "LIVE" | "HISTORICAL" | "STALE" | "UNKNOWN";
  latestObservationAt?: Date;
  responseTimeMs?: number;
  error?: string;
}

export interface SyncExecutionResult {
  sourceId: string;
  status: "SUCCESS" | "PARTIAL" | "UNAVAILABLE" | "ERROR";
  connectionStatus: "CONNECTED" | "STALE" | "UNCONFIGURED" | "UNAVAILABLE" | "ERROR";
  freshnessStatus: "LIVE" | "HISTORICAL" | "STALE" | "UNKNOWN";
  httpStatus?: number;
  responseTimeMs?: number;
  recordsFetched: number;
  recordsInserted: number;
  duplicatesSkipped: number;
  latestObservationTimestamp?: Date;
  errorMessage?: string;
}

export interface DataSourceAdapter<TRaw = unknown, TNormalized = unknown> {
  getSourceMetadata(): SourceMetadata;
  authenticate(): Promise<AuthCheckResult>;
  connect(): Promise<{ ok: boolean; httpStatus?: number; responseTimeMs: number; error?: string }>;
  fetchLatest(options?: FetchOptions): Promise<{
    raw: TRaw;
    httpStatus: number;
    responseTimeMs: number;
  }>;
  fetchHistorical(options: FetchOptions): Promise<{
    raw: TRaw;
    httpStatus: number;
    responseTimeMs: number;
  }>;
  validate(raw: TRaw): { ok: boolean; errors: string[] };
  normalize(raw: TRaw, options?: FetchOptions): AdapterValidationResult<TNormalized>;
  getStatus(): Promise<AdapterStatusReport>;
  getLastSync(): Promise<Date | null>;
}
