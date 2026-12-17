export interface ExecutedToolCall {
  name: string;
  args: Record<string, unknown>;
  status: "OK" | "EMPTY" | "ERROR";
}

export interface DescriptiveStats {
  n: number;
  mean: number;
  median: number;
  stdDev: number;
  variance: number;
  min: number;
  q25: number;
  q75: number;
  iqr: number;
  max: number;
  iqrOutlierCount: number;
  zScoreOutlierCount: number;
}

export interface BivariateCorrelation {
  n: number;
  pearsonR: number;
  spearmanRho: number;
  covariance: number;
  note: string;
}

export interface PredictionErrorMetrics {
  n: number;
  mae: number;
  mse: number;
  rmse: number;
  r2: number;
  wapePct: number | null;
}

export interface KpiMetricItem {
  label: string;
  value: string;
  unit?: string;
  description: string;
  benchmark?: string;
  sourceClassification: string;
  tone?: "normal" | "positive" | "warning" | "critical";
}

export interface FleetTurbineRow {
  turbineId: string;
  observations: number;
  meanWindMs: number;
  meanPowerKw: number;
  totalEnergyMwh: number;
  capacityFactorPct: number;
  zeroNegativePct?: number;
  hubHeightM?: number;
}

export interface TimeSeriesPoint {
  timestamp: string;
  turbineId?: string;
  windSpeedMs: number | null;
  actualPowerKw: number | null;
  expectedPowerKw: number | null;
  residualKw: number | null;
  ambientTempC: number | null;
}

export interface StructuredAnalyticsBundle {
  generatedAtUtc: string;
  dataSourcesUsed: string[];
  targetTurbine: string | null;
  kpis: KpiMetricItem[];
  fleetComparison: FleetTurbineRow[];
  timeSeries: TimeSeriesPoint[];
  statistics: {
    powerKw: DescriptiveStats | null;
    windSpeedMs: DescriptiveStats | null;
    residualKw: DescriptiveStats | null;
    windPowerCorrelation: BivariateCorrelation | null;
    predictionError: PredictionErrorMetrics | null;
    powerHistogram: Array<{ binLabel: string; count: number }>;
    windHistogram: Array<{ binLabel: string; count: number }>;
  };
  anomalies: {
    totalMatching: number;
    items: Array<{
      episodeId: string;
      turbineId: string;
      startTime: string;
      condition: string;
      severity: string;
      durationHours: number;
      meanWindMs: number;
      estimatedLossMwh: number;
    }>;
    bySeverity: Array<{ label: string; count: number; lossMwh: number }>;
    byCondition: Array<{ label: string; count: number; lossMwh: number }>;
  };
  recommendations: Array<{
    episodeId: string;
    turbineId: string;
    severity: string;
    confidence: string;
    measurements: string;
    suggestedAction: string;
    estimatedLossMwh?: number;
  }>;
  modelBenchmarks: {
    comparison: Array<Record<string, unknown>>;
    errorByWindBin: Array<Record<string, unknown>>;
    featureImportance: Array<Record<string, unknown>>;
  };
  shap: {
    predictedPowerKw: number;
    theoreticalPowerKw: number;
    baseValueKw: number;
    contributions: Array<{ feature: string; featureValue: number; shapValueKw: number }>;
  } | null;
  weatherSeries: Array<{
    timestamp: string;
    wind10mMs: number | null;
    wind80mMs: number | null;
    temp2mC: number | null;
  }>;
  regionalEnergyMix: Array<{
    fuelType: string;
    currentMw: number | null;
    sharePct: number | null;
    halfHourMw: number | null;
  }>;
}

export interface AiResponsePayload {
  investigationId?: string;
  agentType?: string;
  agentName?: string;
  modelId?: string;
  query?: string;
  generatedAtUtc?: string;
  answer?: string;
  toolCallsExecuted?: ExecutedToolCall[];
  structuredReport?: Record<string, string>;
  extractedParameters?: Record<string, unknown>;
  executionNote?: string;
  analytics?: StructuredAnalyticsBundle;
}
