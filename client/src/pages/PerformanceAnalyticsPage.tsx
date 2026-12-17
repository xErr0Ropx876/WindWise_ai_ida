import { useMutation, useQuery } from "@tanstack/react-query";
import React, { useState } from "react";
import {
  Bar,
  BarChart,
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
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { CpuChipIcon, CurveChartIcon, TerminalBotIcon } from "../components/retro/RetroIcons";
import { RetroKpiTile, RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";

const TURBINES = [
  "Kelmarsh 1",
  "Kelmarsh 2",
  "Kelmarsh 3",
  "Kelmarsh 4",
  "Kelmarsh 5",
  "Kelmarsh 6",
];

const tooltipStyle = {
  backgroundColor: "#FFFDF8",
  border: "1.5px solid #141413",
  boxShadow: "3px 3px 0px #141413",
  fontFamily: "JetBrains Mono",
  fontSize: "11px",
};

export function PerformanceAnalyticsPage() {
  const [turbineId, setTurbineId] = useState("Kelmarsh 1");
  const [ws, setWs] = useState(8.5);
  const [wd, setWd] = useState(225);
  const [temp, setTemp] = useState(10);
  const [hubHeight, setHubHeight] = useState(78.5);
  const [hour, setHour] = useState(12);
  const [month, setMonth] = useState(6);

  const readingsQuery = useQuery({
    queryKey: ["perf-readings", turbineId],
    queryFn: () =>
      apiRequest<{ total: number; items: Array<Record<string, unknown>> }>(
        `/api/analytics/power-performance?turbine_id=${encodeURIComponent(turbineId)}&limit=300`
      ),
  });

  const evalQuery = useQuery({
    queryKey: ["perf-evaluations"],
    queryFn: () => apiRequest<Record<string, unknown>>("/api/ml/evaluations"),
  });

  const explainMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        wind_speed_ms: ws,
        wind_direction_deg: wd,
        ambient_temp_c: temp,
        hub_height_m: hubHeight,
        hour,
        month,
      };
      const [pred, shap] = await Promise.all([
        apiRequest<Record<string, unknown>>("/api/ml/predict", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
        apiRequest<Record<string, unknown>>("/api/ml/explain", {
          method: "POST",
          body: JSON.stringify(payload),
        }),
      ]);

      let aiExplain: {
        modelId: string;
        explanation: {
          summary: string;
          keyDrivers: string[];
          theoreticalComparison: string;
          engineeringNote: string;
        };
      } | null = null;
      let aiExplainError: string | null = null;

      try {
        aiExplain = await apiRequest("/api/ai/explain-shap", {
          method: "POST",
          body: JSON.stringify({
            inputs: {
              windSpeedMs: ws,
              windDirectionDeg: wd,
              ambientTempC: temp,
              hubHeightM: hubHeight,
              hour,
              month,
            },
            predictedPowerKw: Number(pred.predicted_power_kw),
            theoreticalPowerKw: Number(pred.theoretical_power_kw),
            baseValueKw: Number(shap.base_value_kw),
            contributions: (shap.contributions as Array<{
              feature: string;
              feature_value: number;
              shap_value_kw: number;
            }>) ?? [],
          }),
        });
      } catch (err) {
        aiExplainError =
          err instanceof Error ? err.message : "GEMINI EXPLANATION UNAVAILABLE";
      }

      return { pred, shap, aiExplain, aiExplainError };
    },
  });

  const handleExplain = (e: React.FormEvent) => {
    e.preventDefault();
    explainMutation.mutate();
  };

  if (readingsQuery.isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading historical performance data...
      </div>
    );
  }
  if (readingsQuery.error || !readingsQuery.data) {
    return (
      <EmptyStateBanner
        code="INFERENCE SERVICE UNAVAILABLE"
        detail="Start Python ML service to analyze historical SCADA power performance and SHAP."
      />
    );
  }

  const items = readingsQuery.data.items;
  const timeSeries = items.map((r) => ({
    ts: String(r.timestamp).slice(5, 16),
    actual: Number(r.active_power_clean_kw),
    expected: Number(r.expected_power_kw),
    residual: Number(r.residual_kw),
  }));
  const powerCurve = items.map((r) => ({
    ws: Number(r.wind_speed_ms),
    actual: Number(r.active_power_clean_kw),
    expected: Number(r.expected_power_kw),
  }));

  const windBins = (evalQuery.data?.error_by_wind_bin ?? []) as Array<Record<string, unknown>>;
  const shapContribs = (
    (explainMutation.data?.shap?.contributions as Array<{
      feature: string;
      shap_value_kw: number;
      feature_value: number;
    }>) ?? []
  ).slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /PERFORMANCE
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Performance <em className="italic">Analytics</em> &amp; SHAP Explainability
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Actual vs ML-expected power, power curves, wind-bin error regimes, and TreeExplainer attribution.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge type="HISTORICAL_OBSERVED" />
          <SourceBadge type="ML_PREDICTION" />
          <select
            value={turbineId}
            onChange={(e) => setTurbineId(e.target.value)}
            className="px-3 py-1.5 font-mono text-xs font-semibold"
          >
            {TURBINES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <RetroWindow
          title="PWR://ACTUAL_VS_EXPECTED_KW"
          subtitle={`Actual vs. Expected Power (kW) — ${turbineId}`}
          color="sky"
          rightSlot={<CurveChartIcon className="h-4 w-4 text-retro-ink" />}
          bodyClassName="h-72 p-4"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={timeSeries}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="ts" stroke="#141413" fontSize={10} fontFamily="JetBrains Mono" />
              <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "11px" }} />
              <Line
                type="monotone"
                dataKey="actual"
                name="Actual (kW)"
                stroke="#2563EB"
                strokeWidth={2}
                dot={false}
              />
              <Line
                type="monotone"
                dataKey="expected"
                name="LightGBM Expected (kW)"
                stroke="#16A34A"
                strokeWidth={2}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </RetroWindow>

        <RetroWindow
          title="CRV://POWER_CURVE_SCATTER"
          subtitle="Wind Speed (m/s) vs. Active Power (kW)"
          color="sky"
          bodyClassName="h-72 p-4"
        >
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis
                type="number"
                dataKey="ws"
                name="Wind (m/s)"
                stroke="#141413"
                fontSize={11}
                fontFamily="JetBrains Mono"
              />
              <YAxis
                type="number"
                dataKey="actual"
                name="Power (kW)"
                stroke="#141413"
                fontSize={11}
                fontFamily="JetBrains Mono"
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Scatter name="Actual (kW)" data={powerCurve} fill="#2563EB" fillOpacity={0.65} />
            </ScatterChart>
          </ResponsiveContainer>
        </RetroWindow>
      </div>

      {/* Wind Bin Error Regime */}
      {windBins.length > 0 && (
        <RetroWindow
          title="ERR://TEST_ERROR_BY_WIND_BIN"
          subtitle="Unseen Test Error by 2 m/s Wind Speed Bin (MAE & RMSE in kW)"
          color="yellow"
          bodyClassName="h-64 p-4"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={windBins}>
              <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
              <XAxis dataKey="wind_bin" stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
              <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontFamily: "JetBrains Mono", fontSize: "11px" }} />
              <Bar dataKey="mae_kw" name="MAE (kW)" fill="#2563EB" stroke="#141413" strokeWidth={1} />
              <Bar dataKey="rmse_kw" name="RMSE (kW)" fill="#D97706" stroke="#141413" strokeWidth={1} />
            </BarChart>
          </ResponsiveContainer>
        </RetroWindow>
      )}

      {/* Interactive Single-Point Predictor & SHAP Explainer */}
      <RetroWindow
        title="XAI://LIGHTGBM_PREDICT_AND_SHAP"
        subtitle="Interactive LightGBM Prediction & Exact SHAP Attribution"
        color="lavender"
        rightSlot={<CpuChipIcon className="h-4 w-4 text-retro-ink" />}
        bodyClassName="space-y-4 p-5"
      >
        <form onSubmit={handleExplain} className="grid gap-3 md:grid-cols-6">
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Wind (m/s)
            <input
              type="number"
              step={0.1}
              min={0}
              max={35}
              value={ws}
              onChange={(e) => setWs(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
            />
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Direction (°)
            <input
              type="number"
              min={0}
              max={359}
              value={wd}
              onChange={(e) => setWd(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
            />
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Temp (°C)
            <input
              type="number"
              step={0.5}
              min={-20}
              max={40}
              value={temp}
              onChange={(e) => setTemp(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
            />
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Hub Height (m)
            <select
              value={hubHeight}
              onChange={(e) => setHubHeight(Number(e.target.value))}
              className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
            >
              <option value={78.5}>78.5 m</option>
              <option value={68.5}>68.5 m</option>
            </select>
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Hour / Month
            <div className="mt-1 flex gap-1.5">
              <input
                type="number"
                min={0}
                max={23}
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
                className="w-1/2 px-2 py-1.5 font-mono text-xs"
              />
              <input
                type="number"
                min={1}
                max={12}
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="w-1/2 px-2 py-1.5 font-mono text-xs"
              />
            </div>
          </label>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={explainMutation.isPending}
              className="retro-btn w-full bg-retro-coral py-2 text-xs font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
            >
              {explainMutation.isPending ? "Computing..." : "Predict & Explain"}
            </button>
          </div>
        </form>

        {explainMutation.data && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <RetroKpiTile
                label="ML Expected Power"
                value={`${Number(explainMutation.data.pred.predicted_power_kw).toFixed(1)} kW`}
                accentBg="bg-retro-mint/40"
              />
              <RetroKpiTile
                label="Theoretical Reference"
                value={`${Number(explainMutation.data.pred.theoretical_power_kw).toFixed(1)} kW`}
                accentBg="bg-retro-sky/40"
              />
              <RetroKpiTile
                label="SHAP Base Value"
                value={`${Number(explainMutation.data.shap.base_value_kw).toFixed(1)} kW`}
              />
            </div>

            <div className="h-80 rounded-[4px] border-[1.5px] border-retro-ink bg-retro-paper p-3">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={shapContribs} layout="vertical" margin={{ left: 16, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
                  <XAxis
                    type="number"
                    stroke="#141413"
                    fontSize={11}
                    fontFamily="JetBrains Mono"
                    unit=" kW"
                  />
                  <YAxis
                    type="category"
                    dataKey="feature"
                    stroke="#141413"
                    fontSize={11}
                    fontFamily="JetBrains Mono"
                    interval={0}
                    width={185}
                  />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="shap_value_kw" name="SHAP Impact (kW)" stroke="#141413" strokeWidth={1}>
                    {shapContribs.map((entry) => (
                      <Cell
                        key={entry.feature}
                        fill={entry.shap_value_kw >= 0 ? "#16A34A" : "#D97706"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>

            {explainMutation.data.aiExplain ? (
              <div className="retro-card bg-retro-rowAlt p-4 text-xs">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-retro-ink/20 pb-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase text-retro-ink">
                    <TerminalBotIcon className="h-4 w-4" />
                    Gemini Plain-Language Explanation
                  </div>
                  <span className="retro-badge bg-retro-mint px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    MODEL: {explainMutation.data.aiExplain.modelId}
                  </span>
                </div>
                <p className="leading-relaxed text-retro-ink">
                  {explainMutation.data.aiExplain.explanation.summary}
                </p>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <div className="rounded-[4px] border border-retro-ink bg-retro-paper p-3">
                    <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                      Key SHAP Feature Drivers
                    </div>
                    <ul className="mt-1.5 list-disc space-y-1 pl-4 text-retro-ink">
                      {explainMutation.data.aiExplain.explanation.keyDrivers.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="space-y-2 rounded-[4px] border border-retro-ink bg-retro-paper p-3">
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                        ML vs. Theoretical Curve
                      </div>
                      <p className="mt-1 text-retro-ink">
                        {explainMutation.data.aiExplain.explanation.theoreticalComparison}
                      </p>
                    </div>
                    <div className="border-t border-retro-ink/15 pt-2">
                      <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                        Advisory Engineering Note
                      </div>
                      <p className="mt-1 text-retro-muted">
                        {explainMutation.data.aiExplain.explanation.engineeringNote}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              explainMutation.data.aiExplainError && (
                <EmptyStateBanner
                  code="SOURCE UNAVAILABLE"
                  detail={explainMutation.data.aiExplainError}
                />
              )
            )}
          </div>
        )}
      </RetroWindow>
    </div>
  );
}
