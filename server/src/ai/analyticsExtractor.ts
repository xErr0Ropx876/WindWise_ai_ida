export interface RawExecutedToolOutput {
  name: string;
  args: Record<string, unknown>;
  status: "OK" | "EMPTY" | "ERROR";
  output: unknown;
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

export interface HistogramBin {
  binLabel: string;
  count: number;
}

export interface AnomalySummaryItem {
  episodeId: string;
  turbineId: string;
  startTime: string;
  condition: string;
  severity: string;
  durationHours: number;
  meanWindMs: number;
  estimatedLossMwh: number;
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
    powerHistogram: HistogramBin[];
    windHistogram: HistogramBin[];
  };
  anomalies: {
    totalMatching: number;
    items: AnomalySummaryItem[];
    bySeverity: Array<{ label: string; count: number; lossMwh: number }>;
    byCondition: Array<{ label: string; count: number; lossMwh: number }>;
  };
  recommendations: Array<{
    episodeId: string;
    turbineId: string;
    severity: string;
    confidence: string;
    condition?: string;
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

function roundNum(v: number, digits = 3): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeDescriptiveStats(raw: number[]): DescriptiveStats | null {
  const vals = raw.filter((v) => Number.isFinite(v));
  const n = vals.length;
  if (n < 2) return null;

  const sorted = [...vals].sort((a, b) => a - b);
  const sum = vals.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const variance = vals.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (n - 1);
  const stdDev = Math.sqrt(variance);
  const q25 = percentile(sorted, 0.25);
  const median = percentile(sorted, 0.5);
  const q75 = percentile(sorted, 0.75);
  const iqr = q75 - q25;
  const lowerFence = q25 - 1.5 * iqr;
  const upperFence = q75 + 1.5 * iqr;

  let iqrOutlierCount = 0;
  let zScoreOutlierCount = 0;
  for (const v of vals) {
    if (v < lowerFence || v > upperFence) iqrOutlierCount++;
    if (stdDev > 1e-9 && Math.abs((v - mean) / stdDev) > 3) zScoreOutlierCount++;
  }

  return {
    n,
    mean: roundNum(mean),
    median: roundNum(median),
    stdDev: roundNum(stdDev),
    variance: roundNum(variance),
    min: roundNum(sorted[0]),
    q25: roundNum(q25),
    q75: roundNum(q75),
    iqr: roundNum(iqr),
    max: roundNum(sorted[n - 1]),
    iqrOutlierCount,
    zScoreOutlierCount,
  };
}

function rankArray(vals: number[]): number[] {
  const indexed = vals.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array<number>(vals.length);
  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].v === indexed[i].v) {
      j++;
    }
    const avgRank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].i] = avgRank;
    }
    i = j + 1;
  }
  return ranks;
}

export function computeBivariateCorrelation(
  pairs: Array<[number, number]>
): BivariateCorrelation | null {
  const valid = pairs.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const n = valid.length;
  if (n < 3) return null;

  const xs = valid.map((p) => p[0]);
  const ys = valid.map((p) => p[1]);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let covNum = 0;
  let varX = 0;
  let varY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    covNum += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }
  const denom = Math.sqrt(varX * varY);
  const pearsonR = denom > 1e-12 ? covNum / denom : 0;
  const covariance = covNum / (n - 1);

  const rx = rankArray(xs);
  const ry = rankArray(ys);
  const meanRx = rx.reduce((a, b) => a + b, 0) / n;
  const meanRy = ry.reduce((a, b) => a + b, 0) / n;
  let spNum = 0;
  let spX = 0;
  let spY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanRx;
    const dy = ry[i] - meanRy;
    spNum += dx * dy;
    spX += dx * dx;
    spY += dy * dy;
  }
  const spDen = Math.sqrt(spX * spY);
  const spearmanRho = spDen > 1e-12 ? spNum / spDen : 0;

  return {
    n,
    pearsonR: roundNum(pearsonR, 4),
    spearmanRho: roundNum(spearmanRho, 4),
    covariance: roundNum(covariance, 3),
    note: "Statistical correlation measures co-variation across sampled points and does not by itself prove physical causation.",
  };
}

export function computePredictionErrors(
  pairs: Array<[number, number]>
): PredictionErrorMetrics | null {
  const valid = pairs.filter(([a, p]) => Number.isFinite(a) && Number.isFinite(p));
  const n = valid.length;
  if (n < 2) return null;

  let absErrSum = 0;
  let sqErrSum = 0;
  let absActualSum = 0;
  const actualMean = valid.reduce((acc, [a]) => acc + a, 0) / n;
  let ssTot = 0;

  for (const [actual, pred] of valid) {
    const err = actual - pred;
    absErrSum += Math.abs(err);
    sqErrSum += err * err;
    absActualSum += Math.abs(actual);
    ssTot += (actual - actualMean) ** 2;
  }

  const mae = absErrSum / n;
  const mse = sqErrSum / n;
  const rmse = Math.sqrt(mse);
  const r2 = ssTot > 1e-9 ? 1 - sqErrSum / ssTot : 0;
  const wapePct = absActualSum > 1e-6 ? (absErrSum / absActualSum) * 100 : null;

  return {
    n,
    mae: roundNum(mae, 2),
    mse: roundNum(mse, 2),
    rmse: roundNum(rmse, 2),
    r2: roundNum(r2, 4),
    wapePct: wapePct !== null ? roundNum(wapePct, 2) : null,
  };
}

function buildHistogram(raw: number[], binsCount = 8, unit = ""): HistogramBin[] {
  const vals = raw.filter((v) => Number.isFinite(v));
  if (vals.length < 3) return [];
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  if (max - min < 1e-6) {
    return [{ binLabel: `${roundNum(min, 1)}${unit}`, count: vals.length }];
  }
  const step = (max - min) / binsCount;
  const bins = Array.from({ length: binsCount }, (_, idx) => {
    const lo = min + idx * step;
    const hi = lo + step;
    return {
      binLabel: `${roundNum(lo, 1)}–${roundNum(hi, 1)}${unit}`,
      count: 0,
    };
  });
  for (const v of vals) {
    const idx = Math.min(Math.floor((v - min) / step), binsCount - 1);
    bins[idx].count += 1;
  }
  return bins;
}

export function buildStructuredAnalyticsBundle(
  toolOutputs: RawExecutedToolOutput[]
): StructuredAnalyticsBundle {
  const sources = new Set<string>();
  const fleetMap = new Map<string, FleetTurbineRow>();
  const staticHubMap = new Map<string, number>();
  const timeSeriesMap = new Map<string, TimeSeriesPoint>();
  const anomalyItems: AnomalySummaryItem[] = [];
  let totalMatchingAnomalies = 0;
  const recs: StructuredAnalyticsBundle["recommendations"] = [];
  let modelComparison: Array<Record<string, unknown>> = [];
  let errorByWindBin: Array<Record<string, unknown>> = [];
  let featureImportance: Array<Record<string, unknown>> = [];
  let shapOut: StructuredAnalyticsBundle["shap"] = null;
  const weatherSeries: StructuredAnalyticsBundle["weatherSeries"] = [];
  const regionalEnergyMix: StructuredAnalyticsBundle["regionalEnergyMix"] = [];
  let targetTurbine: string | null = null;
  let modelMetadata: Record<string, unknown> | null = null;

  for (const entry of toolOutputs) {
    if (entry.status !== "OK" || !entry.output || typeof entry.output !== "object") continue;
    const out = entry.output as Record<string, unknown>;
    if (typeof entry.args?.turbineId === "string" && !targetTurbine) {
      targetTurbine = entry.args.turbineId;
    }

    if (entry.name === "get_wind_farm_summary" || entry.name === "compare_turbines") {
      sources.add("Kelmarsh 2017 SCADA (HISTORICAL_OBSERVED, Zenodo 16807551)");
      const turbines = (out.turbines as Array<Record<string, unknown>>) ?? [];
      for (const t of turbines) {
        const title = String(t.Title ?? "");
        const hh = Number(t["Hub Height (m)"]);
        if (title && Number.isFinite(hh)) {
          staticHubMap.set(title, hh);
        }
      }
      const eda = (out.eda_and_quality ?? {}) as Record<string, unknown>;
      const kpis = (eda.fleet_kpis as Array<Record<string, unknown>>) ?? [];
      for (const row of kpis) {
        const id = String(row.turbine_id ?? "");
        if (!id) continue;
        const zeroNegRaw = row.zero_or_negative_pct ?? row.negative_power_pct;
        fleetMap.set(id, {
          turbineId: id,
          observations: Number(row.observations ?? 0),
          meanWindMs: roundNum(Number(row.mean_wind_ms ?? 0), 2),
          meanPowerKw: roundNum(Number(row.mean_power_kw ?? 0), 2),
          totalEnergyMwh: roundNum(Number(row.total_energy_mwh ?? 0), 2),
          capacityFactorPct: roundNum(Number(row.capacity_factor_pct ?? 0), 2),
          zeroNegativePct: Number.isFinite(Number(zeroNegRaw))
            ? roundNum(Number(zeroNegRaw), 2)
            : undefined,
          hubHeightM: staticHubMap.get(id),
        });
      }
    }

    if (entry.name === "get_turbine_readings" || entry.name === "get_power_performance") {
      const items = (out.items as Array<Record<string, unknown>>) ?? [];
      if (items.length > 0) {
        sources.add("Kelmarsh 2017 SCADA Time-Series (HISTORICAL_OBSERVED)");
        for (const r of items) {
          const ts = String(r.timestamp ?? "");
          if (!ts) continue;
          const tid = r.turbine_id ? String(r.turbine_id) : undefined;
          const actual = Number(r.active_power_clean_kw ?? r.active_power_kw);
          const expected = Number(r.expected_power_kw);
          const residual = Number(r.residual_kw);
          const ws = Number(r.wind_speed_ms);
          const temp = Number(r.ambient_temp_c);
          timeSeriesMap.set(`${tid ?? ""}_${ts}`, {
            timestamp: ts,
            turbineId: tid,
            windSpeedMs: Number.isFinite(ws) ? roundNum(ws, 2) : null,
            actualPowerKw: Number.isFinite(actual) ? roundNum(actual, 2) : null,
            expectedPowerKw: Number.isFinite(expected) ? roundNum(expected, 2) : null,
            residualKw: Number.isFinite(residual) ? roundNum(residual, 2) : null,
            ambientTempC: Number.isFinite(temp) ? roundNum(temp, 1) : null,
          });
        }
      }
      const extRecords = (out.records as Array<Record<string, unknown>>) ?? [];
      if (extRecords.length > 0) {
        sources.add("External Telemetry Stream (SIMULATED_TELEMETRY)");
        for (const r of extRecords) {
          const ts = String(r.observationTimestamp ?? "");
          const vals = (r.values ?? {}) as Record<string, unknown>;
          const ws = Number(vals.wind_speed_ms);
          const actual = Number(vals.active_power_kw);
          if (!ts) continue;
          timeSeriesMap.set(`ext_${ts}`, {
            timestamp: ts,
            turbineId: String(r.turbineId ?? ""),
            windSpeedMs: Number.isFinite(ws) ? roundNum(ws, 2) : null,
            actualPowerKw: Number.isFinite(actual) ? roundNum(actual, 2) : null,
            expectedPowerKw: null,
            residualKw: null,
            ambientTempC: null,
          });
        }
      }
    }

    if (entry.name === "get_anomaly_details") {
      sources.add("WindWise Persistent Anomaly Episodes");
      const km = (out.kelmarshEpisodes ?? {}) as Record<string, unknown>;
      totalMatchingAnomalies = Math.max(totalMatchingAnomalies, Number(km.total ?? 0));
      const kmItems = (km.items as Array<Record<string, unknown>>) ?? [];
      for (const ep of kmItems) {
        anomalyItems.push({
          episodeId: String(ep.episode_id ?? ""),
          turbineId: String(ep.turbine_id ?? ""),
          startTime: String(ep.start_time ?? ""),
          condition: String(ep.primary_condition ?? "Unknown"),
          severity: String(ep.severity ?? "Medium"),
          durationHours: roundNum(Number(ep.duration_hours ?? 0), 2),
          meanWindMs: roundNum(Number(ep.mean_wind_ms ?? 0), 2),
          estimatedLossMwh: roundNum(Number(ep.estimated_energy_loss_mwh ?? 0), 2),
        });
      }
    }

    if (entry.name === "get_maintenance_priorities") {
      sources.add("WindWise MILP Optimizer & Deterministic Rules");
      const recBlock = (out.recommendations ?? {}) as Record<string, unknown>;
      const items = (recBlock.items as Array<Record<string, unknown>>) ?? [];
      for (const r of items.slice(0, 8)) {
        recs.push({
          episodeId: String(r.episode_id ?? ""),
          turbineId: String(r.turbine_id ?? ""),
          severity: String(r.severity ?? ""),
          confidence: String(r.confidence ?? ""),
          measurements: String(r.supporting_measurements ?? ""),
          suggestedAction: String(r.suggested_action ?? ""),
          estimatedLossMwh: Number.isFinite(Number(r.estimated_energy_loss_mwh))
            ? roundNum(Number(r.estimated_energy_loss_mwh), 2)
            : undefined,
        });
      }
    }

    if (entry.name === "get_model_metrics") {
      sources.add("LightGBM Power Curve Baseline (ML_PREDICTION)");
      modelMetadata = (out.model_metadata as Record<string, unknown>) ?? null;
      modelComparison = (out.model_comparison as Array<Record<string, unknown>>) ?? [];
      errorByWindBin = (out.error_by_wind_bin as Array<Record<string, unknown>>) ?? [];
      featureImportance = (out.feature_importance as Array<Record<string, unknown>>) ?? [];
    }

    if (entry.name === "get_shap_explanation") {
      sources.add("SHAP TreeExplainer Attribution");
      const contribs = ((out.contributions as Array<Record<string, unknown>>) ?? []).map((c) => ({
        feature: String(c.feature ?? ""),
        featureValue: Number(c.feature_value ?? 0),
        shapValueKw: roundNum(Number(c.shap_value_kw ?? 0), 2),
      }));
      shapOut = {
        predictedPowerKw: roundNum(Number(out.predicted_power_kw ?? 0), 2),
        theoreticalPowerKw: roundNum(Number(out.theoretical_power_kw ?? 0), 2),
        baseValueKw: roundNum(Number(out.base_value_kw ?? 0), 2),
        contributions: contribs,
      };
    }

    if (entry.name === "get_weather_conditions") {
      sources.add("Open-Meteo Gridded Weather (MODELLED_WEATHER)");
      const recsW = (out.records as Array<Record<string, unknown>>) ?? [];
      for (const w of recsW) {
        weatherSeries.push({
          timestamp: String(w.observationTimestamp ?? ""),
          wind10mMs: Number.isFinite(Number(w.windSpeed10mMs))
            ? roundNum(Number(w.windSpeed10mMs), 2)
            : null,
          wind80mMs: Number.isFinite(Number(w.windSpeed80mMs))
            ? roundNum(Number(w.windSpeed80mMs), 2)
            : null,
          temp2mC: Number.isFinite(Number(w.temperature2mC))
            ? roundNum(Number(w.temperature2mC), 1)
            : null,
        });
      }
    }

    if (entry.name === "get_energy_generation") {
      sources.add("Elexon BMRS Great Britain Grid (REGIONAL_ENERGY)");
      const elexon = (out.elexonGbCurrent as Array<Record<string, unknown>>) ?? [];
      for (const row of elexon) {
        regionalEnergyMix.push({
          fuelType: String(row.fuelType ?? ""),
          currentMw: Number.isFinite(Number(row.currentUsage)) ? Number(row.currentUsage) : null,
          sharePct: Number.isFinite(Number(row.currentPercentage))
            ? roundNum(Number(row.currentPercentage), 2)
            : null,
          halfHourMw: Number.isFinite(Number(row.halfHourUsage))
            ? Number(row.halfHourUsage)
            : null,
        });
      }
    }
  }

  // Enrich hub heights on fleetComparison if staticHubMap arrived after fleet_kpis
  const fleetComparison = Array.from(fleetMap.values()).map((row) => ({
    ...row,
    hubHeightM: row.hubHeightM ?? staticHubMap.get(row.turbineId),
  }));

  const timeSeries = Array.from(timeSeriesMap.values()).sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp)
  );

  // Statistics directly from actual timeSeries
  const powerVals = timeSeries.map((p) => p.actualPowerKw).filter((v): v is number => v !== null);
  const windVals = timeSeries.map((p) => p.windSpeedMs).filter((v): v is number => v !== null);
  const residualVals = timeSeries.map((p) => p.residualKw).filter((v): v is number => v !== null);

  const windPowerPairs: Array<[number, number]> = [];
  const actualPredPairs: Array<[number, number]> = [];
  for (const pt of timeSeries) {
    if (pt.windSpeedMs !== null && pt.actualPowerKw !== null) {
      windPowerPairs.push([pt.windSpeedMs, pt.actualPowerKw]);
    }
    if (pt.actualPowerKw !== null && pt.expectedPowerKw !== null) {
      actualPredPairs.push([pt.actualPowerKw, pt.expectedPowerKw]);
    }
  }

  const powerStats = computeDescriptiveStats(powerVals);
  const windStats = computeDescriptiveStats(windVals);
  const residualStats = computeDescriptiveStats(residualVals);
  const windPowerCorrelation = computeBivariateCorrelation(windPowerPairs);
  const predictionError = computePredictionErrors(actualPredPairs);
  const powerHistogram = buildHistogram(powerVals, 8, " kW");
  const windHistogram = buildHistogram(windVals, 8, " m/s");

  // Anomaly aggregations
  const sevMap = new Map<string, { count: number; lossMwh: number }>();
  const condMap = new Map<string, { count: number; lossMwh: number }>();
  for (const item of anomalyItems) {
    const s = sevMap.get(item.severity) ?? { count: 0, lossMwh: 0 };
    s.count += 1;
    s.lossMwh = roundNum(s.lossMwh + item.estimatedLossMwh, 2);
    sevMap.set(item.severity, s);

    const c = condMap.get(item.condition) ?? { count: 0, lossMwh: 0 };
    c.count += 1;
    c.lossMwh = roundNum(c.lossMwh + item.estimatedLossMwh, 2);
    condMap.set(item.condition, c);
  }

  // Grounded KPI extraction (ONLY from observed tool numbers)
  const kpis: KpiMetricItem[] = [];
  const focusRow =
    (targetTurbine ? fleetComparison.find((f) => f.turbineId === targetTurbine) : undefined) ??
    fleetComparison[0];

  if (focusRow) {
    const fleetMeanCf =
      fleetComparison.length > 0
        ? roundNum(
            fleetComparison.reduce((acc, f) => acc + f.capacityFactorPct, 0) /
              fleetComparison.length,
            2
          )
        : null;
    kpis.push({
      label: `${focusRow.turbineId} Capacity Factor`,
      value: `${focusRow.capacityFactorPct.toFixed(2)}`,
      unit: "%",
      description: `Observed across ${focusRow.observations.toLocaleString()} intervals`,
      benchmark: fleetMeanCf !== null ? `Fleet avg: ${fleetMeanCf.toFixed(2)}%` : undefined,
      sourceClassification: "HISTORICAL_OBSERVED",
      tone:
        fleetMeanCf !== null && focusRow.capacityFactorPct < fleetMeanCf ? "warning" : "positive",
    });
    kpis.push({
      label: `${focusRow.turbineId} Mean Active Power`,
      value: `${focusRow.meanPowerKw.toFixed(1)}`,
      unit: "kW",
      description: `Total observed generation: ${focusRow.totalEnergyMwh.toFixed(1)} MWh`,
      benchmark: focusRow.hubHeightM ? `Hub height: ${focusRow.hubHeightM} m` : undefined,
      sourceClassification: "HISTORICAL_OBSERVED",
    });
    kpis.push({
      label: `${focusRow.turbineId} Mean Wind Speed`,
      value: `${focusRow.meanWindMs.toFixed(2)}`,
      unit: "m/s",
      description: "Nacelle hub-height average wind speed",
      sourceClassification: "HISTORICAL_OBSERVED",
    });
  }

  if (totalMatchingAnomalies > 0 || anomalyItems.length > 0) {
    const sampledLoss = anomalyItems.reduce((acc, a) => acc + a.estimatedLossMwh, 0);
    kpis.push({
      label: targetTurbine ? `${targetTurbine} Anomaly Episodes` : "Detected Anomaly Episodes",
      value: String(totalMatchingAnomalies || anomalyItems.length),
      unit: "episodes",
      description:
        anomalyItems.length > 0
          ? `Top ${anomalyItems.length} returned episodes total ${roundNum(sampledLoss, 2)} MWh gap`
          : "Persistent residual / Isolation Forest episodes",
      sourceClassification: "HISTORICAL_OBSERVED",
      tone: "warning",
    });
  }

  if (modelMetadata) {
    const tm = (modelMetadata.test_metrics ?? {}) as Record<string, number>;
    if (Number.isFinite(tm.rmse_kw)) {
      kpis.push({
        label: "LightGBM Test RMSE",
        value: tm.rmse_kw.toFixed(2),
        unit: "kW",
        description: `Normal-operation unseen test R² = ${tm.r2?.toFixed(3) ?? "—"}`,
        sourceClassification: "ML_PREDICTION",
        tone: "positive",
      });
    }
  }

  if (shapOut) {
    kpis.push({
      label: "ML Expected Power",
      value: shapOut.predictedPowerKw.toFixed(1),
      unit: "kW",
      description: `Theoretical ref: ${shapOut.theoreticalPowerKw.toFixed(1)} kW`,
      sourceClassification: "ML_PREDICTION",
      tone: "positive",
    });
  }

  return {
    generatedAtUtc: new Date().toISOString(),
    dataSourcesUsed: Array.from(sources),
    targetTurbine,
    kpis: kpis.slice(0, 6),
    fleetComparison,
    timeSeries,
    statistics: {
      powerKw: powerStats,
      windSpeedMs: windStats,
      residualKw: residualStats,
      windPowerCorrelation,
      predictionError,
      powerHistogram,
      windHistogram,
    },
    anomalies: {
      totalMatching: totalMatchingAnomalies || anomalyItems.length,
      items: anomalyItems,
      bySeverity: Array.from(sevMap.entries()).map(([label, v]) => ({ label, ...v })),
      byCondition: Array.from(condMap.entries())
        .map(([label, v]) => ({ label, ...v }))
        .sort((a, b) => b.lossMwh - a.lossMwh),
    },
    recommendations: recs,
    modelBenchmarks: {
      comparison: modelComparison,
      errorByWindBin,
      featureImportance: featureImportance.slice(0, 12),
    },
    shap: shapOut,
    weatherSeries: [...weatherSeries].reverse(),
    regionalEnergyMix,
  };
}
