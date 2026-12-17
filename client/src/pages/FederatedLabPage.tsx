import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { NetworkMeshIcon, PlayStepIcon, WarningTriangleIcon } from "../components/retro/RetroIcons";
import { RetroKpiTile, RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { ApiError, apiRequest } from "../services/apiClient";

export function FederatedLabPage() {
  const qc = useQueryClient();
  const [numRounds, setNumRounds] = useState(4);
  const [localEpochs, setLocalEpochs] = useState(1);
  const [dpNoiseStd, setDpNoiseStd] = useState(0);
  const [activeExp, setActiveExp] = useState<Record<string, unknown> | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const baselineQuery = useQuery({
    queryKey: ["federated-baseline"],
    queryFn: () => apiRequest<Record<string, unknown>>("/api/federated/baseline"),
  });

  const historyQuery = useQuery({
    queryKey: ["federated-experiments"],
    queryFn: () =>
      apiRequest<{ count: number; experiments: Array<Record<string, unknown>> }>(
        "/api/federated/experiments"
      ),
  });

  const runMutation = useMutation({
    mutationFn: () =>
      apiRequest<Record<string, unknown>>("/api/federated/experiments", {
        method: "POST",
        body: JSON.stringify({
          numRounds,
          localEpochs,
          clientFraction: 1.0,
          dpNoiseStd,
          dpClipNorm: dpNoiseStd > 0 ? 5.0 : undefined,
          maxRowsPerClient: 6000,
        }),
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setActiveExp(res);
      qc.invalidateQueries({ queryKey: ["federated-experiments"] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : "Federated experiment failed.");
    },
  });

  const handleRun = (e: React.FormEvent) => {
    e.preventDefault();
    runMutation.mutate();
  };

  const displayed = activeExp ?? baselineQuery.data;

  if (baselineQuery.isLoading && !activeExp) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading Flower FedAvg baseline experiment...
      </div>
    );
  }

  const comparison = (displayed?.comparison_metrics ?? {}) as Record<string, unknown>;
  const central = (comparison.centralized_pytorch ?? {}) as Record<string, number>;
  const fedGlobal = (comparison.federated_fedavg_global ?? {}) as Record<string, number>;
  const rounds = (displayed?.round_metrics ?? []) as Array<Record<string, unknown>>;
  const clients = (displayed?.clients ?? []) as Array<Record<string, unknown>>;
  const limitations = (displayed?.limitations ?? []) as string[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /FEDERATED
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Federated <em className="italic">AI Lab</em> (Flower + PyTorch)
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Decentralized FedAvg training without transferring raw SCADA rows to a central aggregator.
          </p>
        </div>
        <SourceBadge type="FEDERATED_MODEL_RESULT" />
      </div>

      {/* Mandatory Simulated Partition Banner */}
      <div className="retro-card flex items-start gap-3 bg-retro-yellow p-4 text-xs text-retro-ink">
        <WarningTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-retro-ink" />
        <div>
          <div className="font-mono font-bold uppercase text-retro-ink">
            {String(
              displayed?.experiment_label ??
                "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA"
            )}
          </div>
          <p className="mt-1 text-retro-ink/85">
            Kelmarsh 1–6 turbines belong to a single physical wind farm and are partitioned locally for
            federated research. They are explicitly distinguished from independent external client
            organizations.
          </p>
        </div>
      </div>

      {/* Bounded Experiment Runner */}
      <RetroWindow
        title="FL://BOUNDED_FEDAVG_RUNNER"
        subtitle="Run Bounded Flower FedAvg Experiment"
        color="lavender"
        rightSlot={<NetworkMeshIcon className="h-4 w-4 text-retro-ink" />}
      >
        <form onSubmit={handleRun} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Communication Rounds ({numRounds})
              <input
                type="range"
                min={2}
                max={10}
                value={numRounds}
                onChange={(e) => setNumRounds(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              Local Epochs / Round ({localEpochs})
              <input
                type="range"
                min={1}
                max={3}
                value={localEpochs}
                onChange={(e) => setLocalEpochs(Number(e.target.value))}
                className="mt-2 w-full"
              />
            </label>
            <label className="font-mono text-[11px] font-semibold text-retro-ink">
              DP Gaussian Update Noise (σ = {dpNoiseStd})
              <input
                type="number"
                min={0}
                max={0.1}
                step={0.005}
                value={dpNoiseStd}
                onChange={(e) => setDpNoiseStd(Number(e.target.value))}
                className="mt-1 w-full px-2.5 py-1.5 font-mono text-xs"
              />
            </label>
          </div>
          <button
            type="submit"
            disabled={runMutation.isPending}
            className="retro-btn inline-flex items-center gap-1.5 bg-retro-coral px-4 py-2 text-xs font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
          >
            <PlayStepIcon className="h-3.5 w-3.5" />
            {runMutation.isPending ? "Running Flower FedAvg..." : "Execute Experiment"}
          </button>
        </form>
      </RetroWindow>

      {errorMsg && <EmptyStateBanner code="INFERENCE SERVICE UNAVAILABLE" detail={errorMsg} />}

      {!displayed ? (
        <EmptyStateBanner
          code="INFERENCE SERVICE UNAVAILABLE"
          detail="Start Python ML service to view preserved Flower baseline metrics."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <RetroKpiTile
              label="Centralized PyTorch RMSE"
              value={`${central.rmse_kw?.toFixed(2)} kW`}
              subtext={`R² ${central.r2?.toFixed(4)}`}
              accentBg="bg-retro-sky/35"
            />
            <RetroKpiTile
              label="Flower FedAvg Global RMSE"
              value={`${fedGlobal.rmse_kw?.toFixed(2)} kW`}
              subtext={`R² ${fedGlobal.r2?.toFixed(4)}`}
              accentBg="bg-retro-mint/35"
            />
            <RetroKpiTile
              label="Local-Only Mean (Own Test)"
              value={`${Number(comparison.local_only_mean_own_test_rmse_kw).toFixed(2)} kW`}
            />
            <RetroKpiTile
              label="Local-Only Cross-Fleet RMSE"
              value={`${Number(comparison.local_only_mean_cross_fleet_rmse_kw).toFixed(2)} kW`}
              accentBg="bg-retro-peach/40"
            />
          </div>

          <RetroWindow
            title="PLT://FEDAVG_TEST_RMSE_CONVERGENCE"
            subtitle="Global FedAvg Test RMSE Convergence Across Communication Rounds"
            color="mint"
            bodyClassName="h-64 p-4"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rounds}>
                <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
                <XAxis dataKey="round" stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
                <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#FFFDF8",
                    border: "1.5px solid #141413",
                    boxShadow: "3px 3px 0px #141413",
                    fontFamily: "JetBrains Mono",
                    fontSize: "11px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="global_test_rmse_kw"
                  name="Global Test RMSE (kW)"
                  stroke="#16A34A"
                  strokeWidth={2.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </RetroWindow>

          <RetroWindow
            title={`TBL://PER_CLIENT_ISOLATION_EVALUATION (${clients.length} Simulated Partitions)`}
            color="sky"
          >
            <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
              <table className="w-full text-left text-xs">
                <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                  <tr>
                    <th className="px-3 py-2.5">Client Partition</th>
                    <th className="px-3 py-2.5 text-right">Train Samples</th>
                    <th className="px-3 py-2.5 text-right">Test Samples</th>
                    <th className="px-3 py-2.5 text-right">Local Own RMSE (kW)</th>
                    <th className="px-3 py-2.5 text-right">Local Cross-Fleet RMSE</th>
                    <th className="px-3 py-2.5 text-right">FedAvg Global on Client</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                  {clients.map((c, idx) => {
                    const own = c.local_own_test_metrics as Record<string, number>;
                    const cross = c.local_cross_fleet_test_metrics as Record<string, number>;
                    const fed = c.global_fedavg_on_client_test_metrics as Record<string, number>;
                    return (
                      <tr
                        key={String(c.client_id)}
                        className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                      >
                        <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                          {String(c.client_id)}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {Number(c.train_samples).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {Number(c.eval_samples).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-right text-retro-ink">
                          {own?.rmse_kw?.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-amber-700">
                          {cross?.rmse_kw?.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                          {fed?.rmse_kw?.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </RetroWindow>

          <RetroWindow title="DOC://PRIVACY_AND_SCOPE_LIMITATIONS" color="neutral">
            <ul className="list-disc space-y-1 pl-4 text-xs text-retro-muted">
              {limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </RetroWindow>
        </>
      )}

      {(historyQuery.data?.count ?? 0) > 0 && (
        <RetroWindow
          title={`HIS://STORED_FEDERATED_RUNS (${historyQuery.data?.count})`}
          color="neutral"
        >
          <div className="divide-y divide-retro-ink/20 text-xs">
            {historyQuery.data!.experiments.map((e) => (
              <div key={String(e.experimentId)} className="flex flex-wrap justify-between py-2">
                <span className="font-mono font-bold text-blue-700">{String(e.experimentId)}</span>
                <span className="font-medium text-retro-ink">{String(e.aggregationAlgorithm)}</span>
                <span className="font-mono text-retro-muted">
                  Rounds: {String(e.completedRounds)}
                </span>
              </div>
            ))}
          </div>
        </RetroWindow>
      )}
    </div>
  );
}
