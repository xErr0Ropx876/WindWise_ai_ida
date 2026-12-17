import {
  Bar,
  BarChart,
  Brush,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { StructuredAnalyticsBundle } from "../../types/aiAnalytics";
import { ChartCardWrapper } from "./ChartCardWrapper";

const tooltipStyle = {
  backgroundColor: "#FFFDF8",
  border: "1.5px solid #141413",
  boxShadow: "3px 3px 0px #141413",
  fontFamily: "JetBrains Mono",
  fontSize: "11px",
};

interface AnalyticsChartsProps {
  analytics: StructuredAnalyticsBundle;
}

export function AnalyticsCharts({ analytics }: AnalyticsChartsProps) {
  const {
    fleetComparison,
    targetTurbine,
    timeSeries,
    statistics,
    anomalies,
    modelBenchmarks,
    shap,
    weatherSeries,
    regionalEnergyMix,
  } = analytics;

  const hasFleet = fleetComparison.length > 1;
  const hasTimeSeries = timeSeries.length >= 3;
  const scatterPairs = timeSeries
    .filter((p) => p.windSpeedMs !== null && p.actualPowerKw !== null)
    .map((p) => ({ windMs: p.windSpeedMs!, powerKw: p.actualPowerKw! }));
  const hasScatter = scatterPairs.length >= 3 && statistics.windPowerCorrelation !== null;
  const hasHistogram = statistics.powerHistogram.length >= 3;
  const hasAnomalyBars = anomalies.byCondition.length > 0;
  const hasWindBins = modelBenchmarks.errorByWindBin.length > 0;
  const hasShap = Boolean(shap && shap.contributions.length > 0);
  const hasWeather = weatherSeries.length >= 2;
  const hasEnergy = regionalEnergyMix.length > 0;

  if (
    !hasFleet &&
    !hasTimeSeries &&
    !hasScatter &&
    !hasHistogram &&
    !hasAnomalyBars &&
    !hasWindBins &&
    !hasShap &&
    !hasWeather &&
    !hasEnergy
  ) {
    return null;
  }

  // Build dynamic analytical insights strictly from returned numbers
  let fleetInsight = "";
  if (hasFleet) {
    const sortedCf = [...fleetComparison].sort((a, b) => b.capacityFactorPct - a.capacityFactorPct);
    const best = sortedCf[0];
    const worst = sortedCf[sortedCf.length - 1];
    const focus = targetTurbine
      ? fleetComparison.find((f) => f.turbineId === targetTurbine)
      : undefined;
    fleetInsight = `${best.turbineId} leads the fleet at ${best.capacityFactorPct.toFixed(
      2
    )}% CF (${best.meanPowerKw.toFixed(1)} kW), while ${worst.turbineId} records ${worst.capacityFactorPct.toFixed(
      2
    )}% CF (${worst.meanPowerKw.toFixed(1)} kW)${
      focus && focus.turbineId !== best.turbineId
        ? `; ${focus.turbineId} is ${(best.capacityFactorPct - focus.capacityFactorPct).toFixed(
            2
          )} percentage points below the fleet leader.`
        : "."
    }`;
  }

  const tsDisplay = timeSeries.map((pt) => ({
    ts: pt.timestamp.slice(5, 16).replace("T", " "),
    actualPowerKw: pt.actualPowerKw,
    expectedPowerKw: pt.expectedPowerKw,
    windSpeedMs: pt.windSpeedMs,
    residualKw: pt.residualKw,
  }));

  const tsInsight = statistics.predictionError
    ? `Across n=${statistics.predictionError.n} retrieved intervals, LightGBM expected power achieves R²=${statistics.predictionError.r2} (RMSE=${statistics.predictionError.rmse} kW, MAE=${statistics.predictionError.mae} kW).`
    : statistics.powerKw
    ? `Observed active power across n=${statistics.powerKw.n} sampled timestamps averages ${statistics.powerKw.mean} kW (range ${statistics.powerKw.min}–${statistics.powerKw.max} kW).`
    : undefined;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {hasFleet && (
        <ChartCardWrapper
          title="CMP://FLEET_CAPACITY_FACTOR_AND_POWER"
          subtitle="Kelmarsh 1–6 Capacity Factor (%) & Mean Active Power (kW)"
          insight={fleetInsight}
          csvFilename="windwise_fleet_comparison.csv"
          csvRows={fleetComparison as unknown as Array<Record<string, unknown>>}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={fleetComparison}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis
                dataKey="turbineId"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
              />
              <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" unit="%" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "10px" }} />
              <Bar
                dataKey="capacityFactorPct"
                name="Capacity Factor (%)"
                stroke="#141413"
                strokeWidth={1.2}
              >
                {fleetComparison.map((row) => (
                  <Cell
                    key={row.turbineId}
                    fill={
                      targetTurbine && row.turbineId === targetTurbine ? "#FF8DA1" : "#16A34A"
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasAnomalyBars && (
        <ChartCardWrapper
          title="ANOM://LOSS_BY_OPERATING_CONDITION"
          subtitle="Estimated Energy Gap (MWh) across Retrieved Anomaly Episodes"
          insight={`Returned ${anomalies.items.length} episodes (${anomalies.totalMatching} total matching) across ${anomalies.byCondition.length} condition categories. Note: energy gaps reflect model-expected residuals rather than verified mechanical root causes.`}
          csvFilename="windwise_anomaly_conditions.csv"
          csvRows={anomalies.byCondition}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={anomalies.byCondition} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis
                type="number"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
                unit=" MWh"
              />
              <YAxis
                type="category"
                dataKey="label"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
                interval={0}
                width={150}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar
                dataKey="lossMwh"
                name="Est. Energy Gap (MWh)"
                fill="#FFA94D"
                stroke="#141413"
                strokeWidth={1.2}
              />
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasTimeSeries && (
        <ChartCardWrapper
          title="TS://ACTUAL_VS_EXPECTED_POWER_STREAM"
          subtitle="Actual Active Power (kW) vs. ML Expected Power (kW) & Wind Speed (m/s)"
          insight={tsInsight}
          csvFilename="windwise_timeseries.csv"
          csvRows={timeSeries as unknown as Array<Record<string, unknown>>}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={tsDisplay}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="ts" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <YAxis yAxisId="pw" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <YAxis
                yAxisId="ws"
                orientation="right"
                stroke="#7C3AED"
                fontSize={10}
                fontFamily="JetBrains Mono"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "10px" }} />
              <Line
                yAxisId="pw"
                type="monotone"
                dataKey="actualPowerKw"
                name="Actual (kW)"
                stroke="#2563EB"
                strokeWidth={2}
                dot={false}
              />
              {tsDisplay.some((d) => d.expectedPowerKw !== null) && (
                <Line
                  yAxisId="pw"
                  type="monotone"
                  dataKey="expectedPowerKw"
                  name="Expected (kW)"
                  stroke="#16A34A"
                  strokeWidth={2}
                  dot={false}
                />
              )}
              <Line
                yAxisId="ws"
                type="monotone"
                dataKey="windSpeedMs"
                name="Wind (m/s)"
                stroke="#D97706"
                strokeWidth={1.5}
                dot={false}
              />
              <Brush dataKey="ts" height={18} stroke="#141413" fill="#EFE9DC" />
            </LineChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasScatter && statistics.windPowerCorrelation && (
        <ChartCardWrapper
          title="CORR://WIND_SPEED_VS_ACTIVE_POWER"
          subtitle={`Sample n=${statistics.windPowerCorrelation.n} | Pearson r=${statistics.windPowerCorrelation.pearsonR} | Spearman rho=${statistics.windPowerCorrelation.spearmanRho}`}
          insight={`Pearson r = ${statistics.windPowerCorrelation.pearsonR} and Spearman rho = ${statistics.windPowerCorrelation.spearmanRho}. ${statistics.windPowerCorrelation.note}`}
          csvFilename="windwise_wind_power_scatter.csv"
          csvRows={scatterPairs}
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis
                type="number"
                dataKey="windMs"
                name="Wind Speed"
                unit=" m/s"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
              />
              <YAxis
                type="number"
                dataKey="powerKw"
                name="Active Power"
                unit=" kW"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Scatter name="Observed Points" data={scatterPairs} fill="#2563EB" fillOpacity={0.75} />
            </ScatterChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasHistogram && statistics.powerKw && (
        <ChartCardWrapper
          title="DIST://ACTIVE_POWER_HISTOGRAM"
          subtitle={`Median ${statistics.powerKw.median} kW | IQR ${statistics.powerKw.iqr} kW | Outliers: ${statistics.powerKw.iqrOutlierCount} IQR`}
          insight={`Power distribution spans ${statistics.powerKw.min}–${statistics.powerKw.max} kW (mean ${statistics.powerKw.mean} ± ${statistics.powerKw.stdDev} kW), with ${statistics.powerKw.iqrOutlierCount} IQR outliers and ${statistics.powerKw.zScoreOutlierCount} Z-score (>3σ) outliers.`}
          csvFilename="windwise_power_distribution.csv"
          csvRows={statistics.powerHistogram}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={statistics.powerHistogram}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis
                dataKey="binLabel"
                stroke="#141413"
                fontSize={9}
                fontFamily="JetBrains Mono"
                angle={-20}
                textAnchor="end"
                height={48}
              />
              <YAxis stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Interval Count" fill="#C7B8FF" stroke="#141413" strokeWidth={1.2} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasWindBins && (
        <ChartCardWrapper
          title="ERR://LIGHTGBM_TEST_ERROR_BY_WIND_BIN"
          subtitle="Unseen Chronological Test MAE & RMSE by 2 m/s Wind Speed Bin"
          insight="Model residual dispersion peaks across the steep cubic ramp region (8–14 m/s) where pitch and wake sensitivity are highest."
          csvFilename="windwise_wind_bin_errors.csv"
          csvRows={modelBenchmarks.errorByWindBin}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={modelBenchmarks.errorByWindBin}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="wind_bin" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <YAxis stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" unit=" kW" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "10px" }} />
              <Bar dataKey="mae_kw" name="MAE (kW)" fill="#2563EB" stroke="#141413" strokeWidth={1} />
              <Bar dataKey="rmse_kw" name="RMSE (kW)" fill="#D97706" stroke="#141413" strokeWidth={1} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasShap && shap && (
        <ChartCardWrapper
          title="XAI://SHAP_FEATURE_CONTRIBUTIONS"
          subtitle={`Predicted ${shap.predictedPowerKw} kW vs Theoretical ${shap.theoreticalPowerKw} kW (Base ${shap.baseValueKw} kW)`}
          insight="Green bars push the prediction above the dataset base value; amber bars pull predicted output downward."
          csvFilename="windwise_shap_contributions.csv"
          csvRows={shap.contributions}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={shap.contributions.slice(0, 10)} layout="vertical" margin={{ left: 10, right: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis type="number" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" unit=" kW" />
              <YAxis
                type="category"
                dataKey="feature"
                stroke="#141413"
                fontSize={10}
                fontFamily="JetBrains Mono"
                interval={0}
                width={175}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="shapValueKw" name="SHAP Impact (kW)" stroke="#141413" strokeWidth={1}>
                {shap.contributions.slice(0, 10).map((c) => (
                  <Cell key={c.feature} fill={c.shapValueKw >= 0 ? "#16A34A" : "#D97706"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasWeather && (
        <ChartCardWrapper
          title="MET://OPEN_METEO_WIND_PROFILE"
          subtitle="Gridded Wind Speed 10 m vs 80 m (m/s)"
          insight="Gridded Open-Meteo wind speed provides site-level boundary context rather than turbine nacelle anemometer readings."
          csvFilename="windwise_weather_series.csv"
          csvRows={weatherSeries}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={weatherSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="timestamp" stroke="#141413" fontSize={9} fontFamily="JetBrains Mono" />
              <YAxis stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" unit=" m/s" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "10px" }} />
              <Line type="monotone" dataKey="wind80mMs" name="Wind 80m (m/s)" stroke="#2563EB" dot={false} />
              <Line type="monotone" dataKey="wind10mMs" name="Wind 10m (m/s)" stroke="#16A34A" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}

      {hasEnergy && (
        <ChartCardWrapper
          title="GRID://ELEXON_GB_GENERATION_MIX"
          subtitle="Great Britain Grid Current Outturn by Fuel Category (MW)"
          insight="Represents national Great Britain regional grid generation reported by Elexon BMRS, independent of individual Kelmarsh SCADA turbines."
          csvFilename="windwise_elexon_gb_mix.csv"
          csvRows={regionalEnergyMix}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={regionalEnergyMix}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="fuelType" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <YAxis stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" unit=" MW" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="currentMw" name="Current (MW)" stroke="#141413" strokeWidth={1}>
                {regionalEnergyMix.map((row) => (
                  <Cell
                    key={row.fuelType}
                    fill={row.fuelType === "WIND" ? "#16A34A" : "#2563EB"}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCardWrapper>
      )}
    </div>
  );
}
