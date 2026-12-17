import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { CubeTwinIcon, PlayStepIcon, WarningTriangleIcon } from "../components/retro/RetroIcons";
import { RetroKpiTile, RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { ApiError, apiRequest } from "../services/apiClient";

const KELMARSH_TURBINES = [
  "Kelmarsh 1",
  "Kelmarsh 2",
  "Kelmarsh 3",
  "Kelmarsh 4",
  "Kelmarsh 5",
  "Kelmarsh 6",
];

export function DigitalTwinPage() {
  const qc = useQueryClient();
  const [turbineId, setTurbineId] = useState("Kelmarsh 3");
  const [engine, setEngine] = useState<"lgbm_counterfactual" | "windpowerlib_physics" | "floris_wake">(
    "floris_wake"
  );
  const [windDelta, setWindDelta] = useState(-10);
  const [dirDelta, setDirDelta] = useState(0);
  const [tempDelta, setTempDelta] = useState(0);
  const [yawDeg, setYawDeg] = useState(5);
  const [availabilityPct, setAvailabilityPct] = useState(100);
  const [durationHours, setDurationHours] = useState(4);
  const [simResult, setSimResult] = useState<Record<string, unknown> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const baselineQuery = useQuery({
    queryKey: ["sim-baseline", turbineId],
    queryFn: () =>
      apiRequest<Record<string, unknown>>(
        `/api/simulations/baseline?turbineId=${encodeURIComponent(turbineId)}`
      ),
  });

  const historyQuery = useQuery({
    queryKey: ["sim-history"],
    queryFn: () =>
      apiRequest<{ count: number; runs: Array<Record<string, unknown>> }>(
        "/api/simulations/history?limit=15"
      ),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      apiRequest<Record<string, unknown>>("/api/simulations/what-if", {
        method: "POST",
        body: JSON.stringify({
          turbineId,
          baselineTimestamp: baselineQuery.data?.observation_timestamp,
          simulationEngine: engine,
          windSpeedDeltaPct: windDelta,
          windDirectionDeltaDeg: dirDelta,
          ambientTempDeltaC: tempDelta,
          yawMisalignmentDeg: yawDeg,
          availabilityPct,
          durationHours,
        }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setSimResult(res);
      qc.invalidateQueries({ queryKey: ["sim-history"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Simulation execution failed.");
    },
  });

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    runMutation.mutate();
  };

  const base = baselineQuery.data;
  const chartData = simResult
    ? [
        { name: "Baseline", powerKw: Number(simResult.baseline_predicted_power_kw) },
        { name: "Scenario", powerKw: Number(simResult.scenario_predicted_power_kw) },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /DIGITAL-TWIN
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Digital Twin &amp; <em className="italic">Physics Simulation</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Anchored on actual historical SCADA operating points — counterfactual outputs, not observed telemetry.
          </p>
        </div>
        <div className="flex gap-2">
          <SourceBadge type="HISTORICAL_OBSERVED" />
          <SourceBadge type="COUNTERFACTUAL_SCENARIO" />
        </div>
      </div>

      {/* Real Baseline Card */}
      <RetroWindow
        title="1. VERIFIED REAL-DATA BASELINE"
        color="sky"
        rightSlot={
          <select
            value={turbineId}
            onChange={(e) => setTurbineId(e.target.value)}
            className="px-2.5 py-1 font-mono text-xs font-semibold"
          >
            {KELMARSH_TURBINES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        }
      >
        {baselineQuery.isLoading ? (
          <div className="font-mono text-xs text-retro-muted">Loading baseline record...</div>
        ) : baselineQuery.error || !base ? (
          <EmptyStateBanner
            code="INFERENCE SERVICE UNAVAILABLE"
            detail="Start Python ML service to resolve verified Kelmarsh baseline records."
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <RetroKpiTile
              label="Timestamp (UTC)"
              value={<span className="text-[11px]">{String(base.observation_timestamp)}</span>}
            />
            <RetroKpiTile
              label="Wind Speed"
              value={`${Number(base.wind_speed_ms).toFixed(2)} m/s`}
              accentBg="bg-retro-sky/35"
            />
            <RetroKpiTile
              label="Wind Dir"
              value={`${Number(base.wind_direction_deg).toFixed(1)}°`}
            />
            <RetroKpiTile
              label="Ambient Temp"
              value={`${Number(base.ambient_temp_c).toFixed(1)} °C`}
            />
            <RetroKpiTile label="Hub Height" value={`${Number(base.hub_height_m)} m`} />
            <RetroKpiTile
              label="Observed Power"
              value={`${Number(base.observed_active_power_kw).toFixed(1)} kW`}
              accentBg="bg-retro-mint/35"
            />
          </div>
        )}
      </RetroWindow>

      {/* Scenario Parameters Form */}
      <RetroWindow
        title="2. COUNTERFACTUAL & PHYSICS CONTROLS"
        color="lavender"
        rightSlot={
          <div className="flex items-center gap-2">
            <CubeTwinIcon className="h-3.5 w-3.5 text-retro-ink" />
            <select
              value={engine}
              onChange={(e) =>
                setEngine(
                  e.target.value as "lgbm_counterfactual" | "windpowerlib_physics" | "floris_wake"
                )
              }
              className="px-2.5 py-1 font-mono text-xs font-semibold"
            >
              <option value="floris_wake">NREL FLORIS Wake &amp; Yaw (6-Turbine Array)</option>
              <option value="lgbm_counterfactual">WindWise LightGBM Counterfactual</option>
              <option value="windpowerlib_physics">windpowerlib Senvion MM92 Physics</option>
            </select>
          </div>
        }
      >
        <form onSubmit={handleRun} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Wind Speed Variation ({windDelta}%)
              <input
                type="range"
                min={-50}
                max={50}
                step={1}
                value={windDelta}
                onChange={(e) => setWindDelta(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Wind Direction Shift ({dirDelta}°)
              <input
                type="range"
                min={-180}
                max={180}
                step={5}
                value={dirDelta}
                onChange={(e) => setDirDelta(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Yaw Misalignment ({yawDeg}°)
              <input
                type="range"
                min={-25}
                max={25}
                step={1}
                value={yawDeg}
                onChange={(e) => setYawDeg(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Ambient Temp Shift ({tempDelta} °C)
              <input
                type="number"
                min={-20}
                max={20}
                step={0.5}
                value={tempDelta}
                onChange={(e) => setTempDelta(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Availability (%)
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={availabilityPct}
                onChange={(e) => setAvailabilityPct(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Duration (Hours)
              <input
                type="number"
                min={0.5}
                max={168}
                step={0.5}
                value={durationHours}
                onChange={(e) => setDurationHours(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={runMutation.isPending || !base}
            className="retro-btn inline-flex items-center gap-1.5 bg-retro-coral px-4 py-2 text-xs font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
          >
            <PlayStepIcon className="h-3.5 w-3.5" />
            {runMutation.isPending ? "Simulating..." : "Run Physics/ML Simulation"}
          </button>
        </form>
      </RetroWindow>

      {errorMsg && <EmptyStateBanner code="INFERENCE SERVICE UNAVAILABLE" detail={errorMsg} />}

      {simResult && (
        <RetroWindow
          title={`SIM://${String(simResult.runId ?? "COUNTERFACTUAL_OUTPUT")}`}
          subtitle={`Engine Model: ${String(simResult.model_id ?? "")}`}
          color="peach"
          rightSlot={<SourceBadge type="COUNTERFACTUAL_SCENARIO" />}
          bodyClassName="space-y-4 p-5"
        >
          {Array.isArray(simResult.out_of_domain_warnings) &&
            simResult.out_of_domain_warnings.length > 0 && (
              <div className="retro-card bg-retro-tangerine/70 p-3 text-xs text-retro-ink">
                <div className="mb-1 flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase">
                  <WarningTriangleIcon className="h-4 w-4" /> Out-of-Domain / Model Scope Warning
                </div>
                <ul className="list-disc pl-5">
                  {(simResult.out_of_domain_warnings as string[]).map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <RetroKpiTile
              label="Baseline Power"
              value={`${Number(simResult.baseline_predicted_power_kw).toFixed(1)} kW`}
              accentBg="bg-retro-sky/35"
            />
            <RetroKpiTile
              label="Scenario Power"
              value={`${Number(simResult.scenario_predicted_power_kw).toFixed(1)} kW`}
              accentBg="bg-retro-mint/35"
            />
            <RetroKpiTile
              label="Delta"
              value={`${Number(simResult.absolute_difference_kw).toFixed(1)} kW (${Number(
                simResult.relative_difference_pct
              ).toFixed(1)}%)`}
              accentBg="bg-retro-yellow/45"
            />
            <RetroKpiTile
              label="Energy Impact"
              value={`${Number(simResult.energy_impact_mwh).toFixed(3)} MWh`}
            />
          </div>

          <div className="h-52 rounded-[4px] border-[1.5px] border-retro-ink bg-retro-paper p-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
                <XAxis dataKey="name" stroke="#141413" fontSize={12} fontFamily="JetBrains Mono" />
                <YAxis stroke="#141413" fontSize={12} fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFDF8",
                    border: "1.5px solid #141413",
                    boxShadow: "3px 3px 0px #141413",
                    fontFamily: "JetBrains Mono",
                    fontSize: "11px",
                  }}
                />
                <Bar dataKey="powerKw" name="Power (kW)" fill="#16A34A" stroke="#141413" strokeWidth={1.5} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="grid gap-4 text-xs md:grid-cols-2">
            <div className="retro-card bg-retro-rowAlt p-3">
              <div className="font-mono text-[11px] font-bold uppercase text-retro-ink">
                Assumptions
              </div>
              <ul className="mt-1 list-disc pl-4 text-retro-muted">
                {((simResult.assumptions as string[]) ?? []).map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
            <div className="retro-card bg-retro-rowAlt p-3">
              <div className="font-mono text-[11px] font-bold uppercase text-retro-ink">
                Model Limitations
              </div>
              <ul className="mt-1 list-disc pl-4 text-retro-muted">
                {((simResult.limitations as string[]) ?? []).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          </div>
        </RetroWindow>
      )}

      {(historyQuery.data?.count ?? 0) > 0 && (
        <RetroWindow
          title={`HIS://STORED_SIMULATION_RUNS (${historyQuery.data?.count})`}
          color="neutral"
        >
          <div className="space-y-1.5 text-xs">
            {historyQuery.data!.runs.map((r) => (
              <div
                key={String(r.runId)}
                className="flex flex-wrap items-center justify-between rounded-[4px] border border-retro-ink bg-retro-rowAlt px-3 py-2"
              >
                <span className="font-mono font-bold text-blue-700">{String(r.runId)}</span>
                <span className="font-medium text-retro-ink">{String(r.simulationEngine)}</span>
                <span className="font-mono text-retro-muted">
                  {new Date(String(r.executionTimestamp)).toISOString()}
                </span>
              </div>
            ))}
          </div>
        </RetroWindow>
      )}
    </div>
  );
}
