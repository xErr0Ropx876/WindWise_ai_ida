import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { CaliperWrenchIcon, DatabaseDiskIcon } from "../components/retro/RetroIcons";
import { RetroKpiTile, RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { ApiError, apiRequest } from "../services/apiClient";

export function MaintenanceCentrePage() {
  const qc = useQueryClient();
  const [maxHours, setMaxHours] = useState(24);
  const [maxInterventions, setMaxInterventions] = useState(10);
  const [recoveryPct, setRecoveryPct] = useState(60);

  // Operator feedback log state
  const [logTurbine, setLogTurbine] = useState("Kelmarsh 6");
  const [logEpisode, setLogEpisode] = useState("EP-0001");
  const [logNotes, setLogNotes] = useState("");
  const [logError, setLogError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ["maintenance-priorities", maxHours, maxInterventions, recoveryPct],
    queryFn: () =>
      apiRequest<Record<string, unknown>>(
        `/api/maintenance/priorities?maxHours=${maxHours}&maxInterventions=${maxInterventions}&recoveryEfficiency=${(
          recoveryPct / 100
        ).toFixed(2)}`
      ),
  });

  const historyQuery = useQuery({
    queryKey: ["maintenance-history"],
    queryFn: () =>
      apiRequest<{ count: number; logs: Array<Record<string, unknown>> }>(
        "/api/maintenance/history"
      ),
  });

  const logMutation = useMutation({
    mutationFn: () =>
      apiRequest("/api/maintenance/investigations", {
        method: "POST",
        body: JSON.stringify({
          turbineId: logTurbine,
          episodeId: logEpisode || undefined,
          status: "IN_REVIEW",
          notes: logNotes,
        }),
      }),
    onSuccess: () => {
      setLogError(null);
      setLogNotes("");
      qc.invalidateQueries({ queryKey: ["maintenance-history"] });
    },
    onError: (err) => {
      setLogError(err instanceof ApiError ? err.message : "Failed to save operator note.");
    },
  });

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (logNotes.trim().length < 3) return;
    logMutation.mutate();
  };

  if (isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading MILP maintenance priorities...
      </div>
    );
  }
  if (error || !data) {
    return (
      <EmptyStateBanner
        code="INFERENCE SERVICE UNAVAILABLE"
        detail="Could not load MILP optimization results from ML service."
      />
    );
  }

  const opt = data.optimization as {
    summary: Record<string, number>;
    selected_episodes: Array<Record<string, unknown>>;
    assumptions_disclaimer: string;
  };
  const recs = (
    (data.recommendations as { items?: Array<Record<string, unknown>> })?.items ?? []
  ).slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /MAINTENANCE
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Maintenance <em className="italic">Centre</em> (MILP &amp; Recommendations)
          </h1>
          <p className="mt-1 text-xs text-retro-muted">{opt.assumptions_disclaimer}</p>
        </div>
        <SourceBadge type="HISTORICAL_OBSERVED" />
      </div>

      {/* Interactive Constraint Sliders */}
      <RetroWindow title="OPT://MILP_CONSTRAINT_CONTROLS" color="yellow" bodyClassName="space-y-5 p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Max Inspection Hours ({maxHours} h)
            <input
              type="range"
              min={4}
              max={72}
              step={2}
              value={maxHours}
              onChange={(e) => setMaxHours(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Max Interventions ({maxInterventions})
            <input
              type="range"
              min={1}
              max={25}
              step={1}
              value={maxInterventions}
              onChange={(e) => setMaxInterventions(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </label>
          <label className="font-mono text-[11px] font-semibold text-retro-ink">
            Assumed Recovery Efficiency ({recoveryPct}%)
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={recoveryPct}
              onChange={(e) => setRecoveryPct(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <RetroKpiTile
            label="Selected Episodes"
            value={`${opt.summary.selected_count} / ${opt.summary.total_episodes}`}
            accentBg="bg-retro-mint/35"
          />
          <RetroKpiTile
            label="Hours Used"
            value={`${opt.summary.used_hours?.toFixed(2)} / ${opt.summary.max_inspection_hours} h`}
          />
          <RetroKpiTile
            label="Hypothetical Recoverable"
            value={`${opt.summary.recoverable_mwh?.toFixed(2)} MWh`}
            accentBg="bg-retro-sky/35"
          />
          <RetroKpiTile
            label="Recovery Assumption"
            value={`${opt.summary.recovery_efficiency_pct?.toFixed(0)}%`}
            accentBg="bg-retro-yellow/40"
          />
        </div>

        <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
          <table className="w-full text-left text-xs">
            <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
              <tr>
                <th className="px-3 py-2.5">Episode</th>
                <th className="px-3 py-2.5">Turbine</th>
                <th className="px-3 py-2.5">Condition</th>
                <th className="px-3 py-2.5 text-right">Est. Hours</th>
                <th className="px-3 py-2.5 text-right">Est. Loss (MWh)</th>
                <th className="px-3 py-2.5 text-right">Hypothetical Recovery (MWh)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
              {opt.selected_episodes.map((ep, idx) => (
                <tr
                  key={String(ep.episode_id)}
                  className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                >
                  <td className="px-3 py-2 font-semibold text-blue-700">{String(ep.episode_id)}</td>
                  <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                    {String(ep.turbine_id)}
                  </td>
                  <td className="px-3 py-2 font-sans text-retro-ink">
                    {String(ep.primary_condition)}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {Number(ep.est_inspection_hours).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {Number(ep.estimated_energy_loss_mwh).toFixed(2)}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-emerald-700">
                    {Number(ep.potential_recoverable_mwh).toFixed(3)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </RetroWindow>

      {/* Deterministic Recommendations */}
      {recs.length > 0 && (
        <RetroWindow
          title="REC://AUDITABLE_DETERMINISTIC_RECOMMENDATIONS"
          color="mint"
          rightSlot={<CaliperWrenchIcon className="h-4 w-4 text-retro-ink" />}
        >
          <div className="grid gap-3 md:grid-cols-2">
            {recs.map((r) => (
              <div key={String(r.episode_id)} className="retro-card bg-retro-rowAlt p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-blue-700">
                    {String(r.episode_id)} — {String(r.turbine_id)}
                  </span>
                  <span className="retro-badge bg-retro-tangerine px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    {String(r.severity)} ({String(r.confidence)})
                  </span>
                </div>
                <div className="mt-1.5 font-mono text-[11px] text-retro-muted">
                  {String(r.supporting_measurements)}
                </div>
                <p className="mt-1.5 font-medium text-retro-ink">{String(r.suggested_action)}</p>
              </div>
            ))}
          </div>
        </RetroWindow>
      )}

      {/* Operator Maintenance Feedback Log */}
      <RetroWindow
        title="LOG://OPERATOR_INSPECTION_NOTES"
        color="peach"
        rightSlot={<DatabaseDiskIcon className="h-4 w-4 text-retro-ink" />}
        bodyClassName="space-y-4 p-5"
      >
        <form onSubmit={handleLogSubmit} className="grid gap-3 md:grid-cols-4">
          <input
            type="text"
            value={logTurbine}
            onChange={(e) => setLogTurbine(e.target.value)}
            placeholder="Turbine ID"
            className="px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={logEpisode}
            onChange={(e) => setLogEpisode(e.target.value)}
            placeholder="Episode ID (optional)"
            className="px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={logNotes}
            onChange={(e) => setLogNotes(e.target.value)}
            placeholder="Field inspection or curtailment verification note..."
            className="px-3 py-2 text-xs md:col-span-2"
          />
          <button
            type="submit"
            disabled={logMutation.isPending}
            className="retro-btn bg-retro-coral py-2 text-xs font-bold text-retro-ink hover:bg-retro-coralHover md:col-span-4"
          >
            {logMutation.isPending ? "Saving..." : "Log Maintenance Note"}
          </button>
        </form>
        {logError && <p className="font-mono text-xs font-semibold text-red-700">{logError}</p>}

        {(historyQuery.data?.count ?? 0) > 0 && (
          <div className="space-y-2 text-xs">
            {historyQuery.data!.logs.map((l) => (
              <div
                key={String(l._id)}
                className="rounded-[4px] border border-retro-ink bg-retro-rowAlt px-3 py-2"
              >
                <span className="mr-2 font-mono font-bold text-blue-700">
                  {String(l.turbineId)}
                </span>
                {l.episodeId ? (
                  <span className="mr-2 font-mono text-retro-muted">({String(l.episodeId)})</span>
                ) : null}
                <span className="text-retro-ink">{String(l.notes)}</span>
                <span className="ml-2 font-mono text-[10px] text-retro-muted">
                  by {String(l.operatorName)}
                </span>
              </div>
            ))}
          </div>
        )}
      </RetroWindow>
    </div>
  );
}
