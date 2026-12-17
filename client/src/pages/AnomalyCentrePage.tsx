import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";

const TURBINES = [
  "All",
  "Kelmarsh 1",
  "Kelmarsh 2",
  "Kelmarsh 3",
  "Kelmarsh 4",
  "Kelmarsh 5",
  "Kelmarsh 6",
];
const SEVERITIES = ["All", "Critical", "High", "Medium", "Low"];

export function AnomalyCentrePage() {
  const [turbineFilter, setTurbineFilter] = useState("All");
  const [severityFilter, setSeverityFilter] = useState("All");

  const { data, isLoading, error } = useQuery({
    queryKey: ["kelmarsh-anomalies", turbineFilter, severityFilter],
    queryFn: () => {
      const p = new URLSearchParams({ limit: "50" });
      if (turbineFilter !== "All") p.set("turbine_id", turbineFilter);
      if (severityFilter !== "All") p.set("severity", severityFilter);
      return apiRequest<{ total: number; items: Array<Record<string, unknown>> }>(
        `/api/analytics/anomalies?${p.toString()}`
      );
    },
  });

  if (isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading anomaly episodes...
      </div>
    );
  }
  if (error || !data) {
    return (
      <EmptyStateBanner
        code="INFERENCE SERVICE UNAVAILABLE"
        detail="Could not retrieve anomaly episodes from ML service."
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /ANOMALIES
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Anomaly <em className="italic">Centre</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Preserved persistent anomaly episodes ({data.total} matching) — advisory deviations, not confirmed mechanical failures.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge type="HISTORICAL_OBSERVED" />
          <select
            value={turbineFilter}
            onChange={(e) => setTurbineFilter(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-xs font-semibold"
          >
            {TURBINES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="px-2.5 py-1.5 font-mono text-xs font-semibold"
          >
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {data.items.length === 0 ? (
        <EmptyStateBanner
          code="NO DATA AVAILABLE"
          detail="No anomaly episodes match the selected turbine and severity filter."
        />
      ) : (
        <RetroWindow
          title={`ALM://PERSISTENT_ANOMALY_EPISODES (${data.total})`}
          subtitle="Residual MAD + Isolation Forest + Physical Low-Wind Guard"
          color="coral"
        >
          <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
            <table className="w-full text-left text-xs">
              <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                <tr>
                  <th className="px-3 py-2.5">Episode</th>
                  <th className="px-3 py-2.5">Turbine</th>
                  <th className="px-3 py-2.5">Interval (UTC)</th>
                  <th className="px-3 py-2.5">Condition</th>
                  <th className="px-3 py-2.5">Severity</th>
                  <th className="px-3 py-2.5 text-right">Duration (h)</th>
                  <th className="px-3 py-2.5 text-right">Mean Wind (m/s)</th>
                  <th className="px-3 py-2.5 text-right">Est. Gap (MWh)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                {data.items.map((ep, idx) => (
                  <tr
                    key={String(ep.episode_id)}
                    className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                  >
                    <td className="px-3 py-2 font-semibold text-blue-700">
                      {String(ep.episode_id)}
                    </td>
                    <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                      {String(ep.turbine_id)}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-retro-muted">
                      {String(ep.start_time)}
                    </td>
                    <td className="px-3 py-2 font-sans text-retro-ink">
                      {String(ep.primary_condition)}
                    </td>
                    <td className="px-3 py-2 font-mono">
                      <span
                        className={`retro-badge px-2 py-0.5 text-[10px] font-bold uppercase text-retro-ink ${
                          ep.severity === "Critical"
                            ? "bg-retro-coral"
                            : ep.severity === "High"
                            ? "bg-retro-tangerine"
                            : "bg-retro-sky"
                        }`}
                      >
                        {String(ep.severity)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-retro-ink">
                      {Number(ep.duration_hours).toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right text-retro-ink">
                      {Number(ep.mean_wind_ms).toFixed(2)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-amber-700">
                      {Number(ep.estimated_energy_loss_mwh).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </RetroWindow>
      )}
    </div>
  );
}
