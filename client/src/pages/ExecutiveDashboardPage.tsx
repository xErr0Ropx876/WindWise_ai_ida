import { useQuery } from "@tanstack/react-query";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { RetroKpiTile, RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";
import { DashboardSummaryResponse } from "../types/api";

export function ExecutiveDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["dashboard-summary"],
    queryFn: () => apiRequest<DashboardSummaryResponse>("/api/dashboard/summary"),
  });

  if (isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading platform summary...
      </div>
    );
  }

  if (error || !data) {
    return (
      <EmptyStateBanner
        code="SOURCE UNAVAILABLE"
        detail={error instanceof Error ? error.message : "Could not reach backend API."}
      />
    );
  }

  const reg = data.registeredOperational;
  const meta = (data.historicalResearch?.evaluations?.model_metadata ?? {}) as Record<string, unknown>;
  const testMetrics = (meta.test_metrics ?? {}) as Record<string, number>;
  const fleetKpis = data.historicalResearch?.summary?.eda_and_quality?.fleet_kpis ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /EXECUTIVE-DASHBOARD
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Executive Operations <em className="italic">Dashboard</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Real operational telemetry separated strictly from preserved Kelmarsh 2017 historical research.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`retro-badge px-3 py-1 font-mono text-[11px] font-bold uppercase text-retro-ink ${
              data.mlService.status === "CONNECTED" ? "bg-retro-mint" : "bg-retro-coral"
            }`}
          >
            ML SERVICE: {data.mlService.status}
          </span>
        </div>
      </div>

      {/* Live / Registered Operational State */}
      <RetroWindow
        title="SYS://REGISTERED_OPERATIONAL_SOURCES"
        color="peach"
        rightSlot={
          reg.latestSensorObservation ? (
            <SourceBadge type={reg.latestSensorObservation.sourceType} />
          ) : undefined
        }
      >
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {[
            { label: "Registered Farms", value: reg.farmsCount },
            { label: "Registered Turbines", value: reg.turbinesCount },
            { label: "Stored Predictions", value: reg.predictionsCount },
            { label: "Detected Anomalies", value: reg.anomaliesCount },
            { label: "Open Alerts", value: reg.openAlertsCount },
          ].map((stat) => (
            <RetroKpiTile key={stat.label} label={stat.label} value={stat.value} />
          ))}
        </div>

        {reg.statusMessage && (
          <div className="mt-4">
            <EmptyStateBanner
              code="NO DATA AVAILABLE"
              detail="No operational wind farms, turbines, or external API telemetry records are registered in MongoDB yet. Sync an external adapter in Data Source Manager without fabricated seed data."
            />
          </div>
        )}
      </RetroWindow>

      {/* Historical Kelmarsh 2017 Research Baseline */}
      <RetroWindow
        title="RES://KELMARSH_2017_BASELINE"
        subtitle="Preserved Research Baseline — Kelmarsh Wind Farm (2017) | 6 × Senvion MM92 (2,050 kW) | Zenodo 16807551 (CC BY 4.0)"
        color="sky"
        rightSlot={<SourceBadge type="HISTORICAL_OBSERVED" />}
      >
        {data.mlService.status === "UNAVAILABLE" || !data.historicalResearch ? (
          <EmptyStateBanner
            code="INFERENCE SERVICE UNAVAILABLE"
            detail="Start the Python FastAPI ML service on port 8000 to load preserved Kelmarsh research metrics and historical datasets."
          />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
              <RetroKpiTile
                label="Selected Model"
                value={String(meta.best_model_name ?? "LightGBM")}
                accentBg="bg-retro-mint/40"
              />
              <RetroKpiTile
                label="Test RMSE (Normal)"
                value={`${testMetrics.rmse_kw?.toFixed(2)} kW`}
              />
              <RetroKpiTile
                label="Test MAE (Normal)"
                value={`${testMetrics.mae_kw?.toFixed(2)} kW`}
              />
              <RetroKpiTile
                label="Test R²"
                value={testMetrics.r2?.toFixed(4)}
                accentBg="bg-retro-sky/40"
              />
              <RetroKpiTile
                label="Test WAPE"
                value={`${testMetrics.wape_pct?.toFixed(2)}%`}
              />
            </div>

            {fleetKpis.length > 0 && (
              <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
                <table className="w-full text-left text-xs">
                  <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                    <tr>
                      <th className="px-3 py-2.5">Turbine</th>
                      <th className="px-3 py-2.5 text-right">Observations</th>
                      <th className="px-3 py-2.5 text-right">Mean Wind (m/s)</th>
                      <th className="px-3 py-2.5 text-right">Mean Power (kW)</th>
                      <th className="px-3 py-2.5 text-right">Total Energy (MWh)</th>
                      <th className="px-3 py-2.5 text-right">Capacity Factor (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                    {fleetKpis.map((row, idx) => (
                      <tr
                        key={String(row.turbine_id)}
                        className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                      >
                        <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                          {String(row.turbine_id)}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {Number(row.observations).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {Number(row.mean_wind_ms).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {Number(row.mean_power_kw).toFixed(1)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                          {Number(row.total_energy_mwh).toFixed(1)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-blue-700">
                          {Number(row.capacity_factor_pct).toFixed(2)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </RetroWindow>
    </div>
  );
}
