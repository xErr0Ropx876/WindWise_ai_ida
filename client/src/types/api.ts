export type SourceClassification =
  | "HISTORICAL_OBSERVED"
  | "LIVE_OBSERVED"
  | "SIMULATED_TELEMETRY"
  | "MODELLED_WEATHER"
  | "WEATHER_FORECAST"
  | "REGIONAL_ENERGY"
  | "ML_PREDICTION"
  | "PHYSICS_SIMULATION"
  | "COUNTERFACTUAL_SCENARIO"
  | "FEDERATED_MODEL_RESULT";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "admin" | "engineer" | "operator" | "viewer";
  authProvider?: "local" | "google" | "hybrid";
  avatarUrl?: string | null;
  organization?: string | null;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface DataSourceRecord {
  sourceId: string;
  name: string;
  provider: string;
  sourceClassification: SourceClassification;
  connectionStatus: "CONNECTED" | "STALE" | "UNCONFIGURED" | "UNAVAILABLE" | "ERROR";
  lastSyncAt?: string;
  latestObservationAt?: string;
  freshnessStatus: "LIVE" | "HISTORICAL" | "STALE" | "UNKNOWN";
  lastError?: string;
}

export interface DashboardSummaryResponse {
  registeredOperational: {
    farmsCount: number;
    turbinesCount: number;
    predictionsCount: number;
    anomaliesCount: number;
    openAlertsCount: number;
    latestSensorObservation: {
      sourceId: string;
      sourceType: SourceClassification;
      turbineId: string;
      observationTimestamp: string;
      freshnessStatus: string;
    } | null;
    statusMessage: string | null;
  };
  dataSources: DataSourceRecord[];
  mlService: {
    status: "CONNECTED" | "UNAVAILABLE";
    message: string | null;
  };
  historicalResearch: {
    sourceClassification: SourceClassification;
    summary: {
      turbines: Array<Record<string, unknown>>;
      eda_and_quality: {
        quality_metrics: Record<string, unknown>;
        fleet_kpis: Array<Record<string, unknown>>;
        hypothesis_tests: Record<string, unknown>;
      };
    };
    evaluations: {
      model_metadata: Record<string, unknown>;
      model_comparison: Array<Record<string, unknown>>;
      error_by_wind_bin: Array<Record<string, unknown>>;
      feature_importance: Array<Record<string, unknown>>;
    };
  } | null;
}
