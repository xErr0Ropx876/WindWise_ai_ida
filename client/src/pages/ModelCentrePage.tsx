import { useQuery } from "@tanstack/react-query";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";

export function ModelCentrePage() {
  const modelsQuery = useQuery({
    queryKey: ["ml-models"],
    queryFn: () =>
      apiRequest<{ count: number; models: Array<Record<string, unknown>> }>("/api/models"),
  });

  const evalQuery = useQuery({
    queryKey: ["ml-evaluations"],
    queryFn: () => apiRequest<Record<string, unknown>>("/api/ml/evaluations"),
  });

  if (modelsQuery.isLoading || evalQuery.isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading model registry &amp; evaluations...
      </div>
    );
  }

  if (modelsQuery.error || evalQuery.error) {
    return (
      <EmptyStateBanner
        code="INFERENCE SERVICE UNAVAILABLE"
        detail="Python ML service is unreachable. Start ml-service to inspect registered models and evaluation benchmarks."
      />
    );
  }

  const models = modelsQuery.data?.models ?? [];
  const comparison = (evalQuery.data?.model_comparison ?? []) as Array<Record<string, unknown>>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /MODELS
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Model <em className="italic">Centre</em> &amp; Compatibility Registry
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Registered models, feature contracts, units, and preserved Kelmarsh 2017 evaluation benchmarks.
          </p>
        </div>
        <SourceBadge type="HISTORICAL_OBSERVED" />
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {models.map((m) => (
          <RetroWindow
            key={String(m.model_id)}
            title={String(m.model_id)}
            color={String(m.model_id).includes("lgbm") ? "mint" : "lavender"}
            rightSlot={
              <span className="retro-badge bg-retro-paper px-1.5 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                {String(m.status)}
              </span>
            }
            bodyClassName="space-y-3 p-4"
          >
            <p className="text-xs text-retro-ink">{String(m.description)}</p>
            <div className="space-y-1 border-t border-retro-ink/20 pt-2 font-mono text-[11px] text-retro-muted">
              <div>Pipeline: {String(m.pipeline)}</div>
              <div>Dataset: {String(m.training_dataset)}</div>
              <div>
                Cadence: {m.sampling_interval_minutes ? `${m.sampling_interval_minutes} min` : "N/A"}
              </div>
            </div>
          </RetroWindow>
        ))}
      </div>

      <RetroWindow
        title="BENCH://KELMARSH_2017_CHRONOLOGICAL_SPLIT"
        subtitle="Preserved Model Comparison (Kelmarsh 2017 Chronological Split)"
        color="sky"
      >
        <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
          <table className="w-full text-left text-xs">
            <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
              <tr>
                <th className="px-3 py-2.5">Model</th>
                <th className="px-3 py-2.5 text-right">Val RMSE (kW)</th>
                <th className="px-3 py-2.5 text-right">Test Normal RMSE (kW)</th>
                <th className="px-3 py-2.5 text-right">Test Normal MAE (kW)</th>
                <th className="px-3 py-2.5 text-right">Test R²</th>
                <th className="px-3 py-2.5 text-right">WAPE (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
              {comparison.map((row, idx) => (
                <tr
                  key={String(row.model)}
                  className={
                    String(row.model).toLowerCase().includes("lightgbm")
                      ? "bg-retro-mint/25"
                      : idx % 2 === 0
                      ? "bg-retro-paper"
                      : "bg-retro-rowAlt"
                  }
                >
                  <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                    {String(row.model)}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {Number(row.val_rmse_kw).toFixed(3)}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-emerald-700">
                    {Number(row.test_norm_rmse_kw).toFixed(3)}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {Number(row.test_norm_mae_kw).toFixed(3)}
                  </td>
                  <td className="px-3 py-2 text-right font-bold text-blue-700">
                    {Number(row.test_norm_r2).toFixed(4)}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {Number(row.test_norm_wape_pct).toFixed(2)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </RetroWindow>
    </div>
  );
}
