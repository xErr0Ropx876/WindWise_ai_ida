import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { CheckSquareIcon, OscilloscopeIcon, PlayStepIcon } from "../components/retro/RetroIcons";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { useSocket } from "../contexts/SocketContext";
import { ApiError, apiRequest } from "../services/apiClient";
import { SourceClassification } from "../types/api";

interface SensorRecord {
  _id: string;
  sourceId: string;
  sourceType: SourceClassification;
  turbineId: string;
  observationTimestamp: string;
  freshnessStatus: string;
  values: Record<string, number | null>;
  provenance: string;
}

interface AlertRecord {
  _id: string;
  alertType: string;
  severity: string;
  sourceId: string;
  turbineId?: string;
  message: string;
  observedAt: string;
  acknowledged: boolean;
}

export function LiveMonitoringPage() {
  const qc = useQueryClient();
  const { socket } = useSocket();
  const [analysisSummary, setAnalysisSummary] = useState<Record<string, unknown> | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const telemetryQuery = useQuery({
    queryKey: ["telemetry-analytics"],
    queryFn: () =>
      apiRequest<{ count: number; statusMessage: string | null; records: SensorRecord[] }>(
        "/api/analytics/telemetry?limit=100"
      ),
  });

  const alertsQuery = useQuery({
    queryKey: ["dashboard-alerts"],
    queryFn: () =>
      apiRequest<{ count: number; alerts: AlertRecord[] }>("/api/dashboard/alerts?limit=25"),
  });

  const anomaliesQuery = useQuery({
    queryKey: ["stored-telemetry-anomalies"],
    queryFn: () =>
      apiRequest<{ count: number; anomalies: Array<Record<string, unknown>> }>(
        "/api/ml/telemetry-anomalies"
      ),
  });

  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      qc.invalidateQueries({ queryKey: ["telemetry-analytics"] });
      qc.invalidateQueries({ queryKey: ["dashboard-alerts"] });
      qc.invalidateQueries({ queryKey: ["stored-telemetry-anomalies"] });
    };
    socket.on("sensor:new", refresh);
    socket.on("prediction:new", refresh);
    socket.on("anomaly:new", refresh);
    socket.on("alert:new", refresh);
    return () => {
      socket.off("sensor:new", refresh);
      socket.off("prediction:new", refresh);
      socket.off("anomaly:new", refresh);
      socket.off("alert:new", refresh);
    };
  }, [socket, qc]);

  const runPipelineMutation = useMutation({
    mutationFn: (sourceId: string) =>
      apiRequest<Record<string, unknown>>("/api/ml/run-telemetry-anomaly", {
        method: "POST",
        body: JSON.stringify({ sourceId, limit: 200 }),
      }),
    onSuccess: (res) => {
      setAnalysisError(null);
      setAnalysisSummary(res);
      qc.invalidateQueries({ queryKey: ["dashboard-alerts"] });
      qc.invalidateQueries({ queryKey: ["stored-telemetry-anomalies"] });
    },
    onError: (err) => {
      setAnalysisError(err instanceof ApiError ? err.message : "Pipeline execution failed.");
    },
  });

  const ackMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/dashboard/alerts/${encodeURIComponent(id)}/acknowledge`, {
        method: "POST",
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["dashboard-alerts"] }),
  });

  if (telemetryQuery.isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading telemetry records...
      </div>
    );
  }
  if (telemetryQuery.error || !telemetryQuery.data) {
    return (
      <EmptyStateBanner
        code="SOURCE UNAVAILABLE"
        detail="Could not fetch telemetry stream from backend."
      />
    );
  }

  if (telemetryQuery.data.count === 0) {
    return (
      <div className="space-y-4">
        <h1 className="font-serif text-3xl font-bold text-retro-ink">
          Live &amp; External Telemetry <em className="italic">Monitoring</em>
        </h1>
        <EmptyStateBanner
          code="NO DATA AVAILABLE"
          detail="No external telemetry readings have been synced yet. Visit Data Source Manager and sync ThingSpeak Channel 3596991 to inspect real retrieved simulated telemetry."
        />
      </div>
    );
  }

  const latest = telemetryQuery.data.records[0];
  const chartData = [...telemetryQuery.data.records].reverse().map((r) => ({
    time: new Date(r.observationTimestamp).toISOString().slice(11, 16),
    windSpeed: r.values.wind_speed_ms,
    powerKw: r.values.active_power_kw,
  }));

  const powerCompat = analysisSummary?.powerModelCompatibility as
    | { modelId?: string; status?: string; errors?: string[] }
    | undefined;
  const telRes = analysisSummary?.telemetryAnomalyResult as
    | {
        model_id?: string;
        anomalous_rows?: number;
        episode_count?: number;
        validation_limitations?: string;
      }
    | undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /MONITORING
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Telemetry Monitoring &amp; <em className="italic">Live ML Routing</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">{latest.provenance}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge type={latest.sourceType} />
          <span
            className={`retro-badge px-2.5 py-0.5 font-mono text-[10px] font-bold text-retro-ink ${
              latest.freshnessStatus === "LIVE" ? "bg-retro-mint" : "bg-retro-yellow"
            }`}
          >
            {latest.freshnessStatus} ({new Date(latest.observationTimestamp).toISOString()})
          </span>
          <button
            type="button"
            disabled={runPipelineMutation.isPending}
            onClick={() => runPipelineMutation.mutate(latest.sourceId)}
            className="retro-btn inline-flex items-center gap-1.5 bg-retro-coral px-3 py-1.5 text-xs font-bold text-retro-ink hover:bg-retro-coralHover disabled:opacity-50"
          >
            <PlayStepIcon className="h-3.5 w-3.5" />
            {runPipelineMutation.isPending ? "Analyzing..." : "Run ML Compatibility & Anomaly"}
          </button>
        </div>
      </div>

      {analysisError && <EmptyStateBanner code="INFERENCE SERVICE UNAVAILABLE" detail={analysisError} />}

      {analysisSummary && (
        <div className="grid gap-4 md:grid-cols-2">
          <RetroWindow
            title={`COMPAT://${powerCompat?.modelId ?? "kelmarsh-lgbm-power-v1"}`}
            color="yellow"
            rightSlot={
              <span className="retro-badge bg-retro-coral px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                {powerCompat?.status}
              </span>
            }
          >
            <ul className="list-disc space-y-1 pl-4 text-xs text-retro-ink">
              {(powerCompat?.errors ?? []).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </RetroWindow>

          <RetroWindow
            title={`PIP_C://${telRes?.model_id ?? "telemetry-anomaly-v1"}`}
            color="mint"
            rightSlot={
              <span className="retro-badge bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                {telRes?.anomalous_rows ?? 0} anomalous / {telRes?.episode_count ?? 0} episodes
              </span>
            }
          >
            <p className="text-xs text-retro-muted">{telRes?.validation_limitations}</p>
          </RetroWindow>
        </div>
      )}

      <RetroWindow
        title="OSC://POWER_AND_WIND_STREAM"
        subtitle={`Retrieved Power (kW) & Wind Speed (m/s) — ${latest.turbineId}`}
        color="mint"
        rightSlot={<OscilloscopeIcon className="h-4 w-4 text-retro-ink" />}
        bodyClassName="h-72 p-4"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
            <XAxis dataKey="time" stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
            <YAxis yAxisId="left" stroke="#16A34A" fontSize={11} fontFamily="JetBrains Mono" />
            <YAxis
              yAxisId="right"
              orientation="right"
              stroke="#2563EB"
              fontSize={11}
              fontFamily="JetBrains Mono"
            />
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
              yAxisId="left"
              type="monotone"
              dataKey="powerKw"
              name="Power (kW)"
              stroke="#16A34A"
              strokeWidth={2}
              dot={false}
            />
            <Line
              yAxisId="right"
              type="monotone"
              dataKey="windSpeed"
              name="Wind (m/s)"
              stroke="#2563EB"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </RetroWindow>

      {/* Evidence-based Alerts */}
      <RetroWindow
        title={`LOG://EVIDENCE_BASED_ALERTS (${alertsQuery.data?.count ?? 0})`}
        color="coral"
      >
        {(alertsQuery.data?.alerts ?? []).length === 0 ? (
          <p className="font-mono text-xs text-retro-muted">
            NO DATA AVAILABLE — Run ML analysis above to evaluate alerts.
          </p>
        ) : (
          <div className="space-y-2">
            {alertsQuery.data!.alerts.map((al) => (
              <div
                key={al._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border-[1.5px] border-retro-ink bg-retro-rowAlt px-3 py-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="retro-badge bg-retro-tangerine px-1.5 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    {al.severity}
                  </span>
                  <span className="font-medium text-retro-ink">{al.message}</span>
                  <span className="font-mono text-[10px] text-retro-muted">
                    {new Date(al.observedAt).toISOString()}
                  </span>
                </div>
                {al.acknowledged ? (
                  <span className="retro-badge inline-flex items-center gap-1 bg-retro-mint px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    <CheckSquareIcon className="h-3.5 w-3.5" /> ACK
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => ackMutation.mutate(al._id)}
                    className="retro-btn bg-retro-paper px-2.5 py-0.5 font-mono text-[11px] font-semibold text-retro-ink hover:bg-retro-mint"
                  >
                    Acknowledge
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </RetroWindow>

      {/* Persisted Telemetry Anomalies */}
      {(anomaliesQuery.data?.count ?? 0) > 0 && (
        <RetroWindow
          title={`DB://STORED_TELEMETRY_EPISODES (${anomaliesQuery.data?.count})`}
          color="lavender"
        >
          <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
            <table className="w-full text-left text-xs">
              <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                <tr>
                  <th className="px-3 py-2">Episode</th>
                  <th className="px-3 py-2">Condition</th>
                  <th className="px-3 py-2">Severity</th>
                  <th className="px-3 py-2 text-right">Steps</th>
                  <th className="px-3 py-2 text-right">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                {anomaliesQuery.data!.anomalies.map((ep, idx) => (
                  <tr
                    key={String(ep._id)}
                    className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                  >
                    <td className="px-3 py-2 font-semibold text-blue-700">{String(ep.episodeId)}</td>
                    <td className="px-3 py-2 font-sans text-retro-ink">
                      {String(ep.primaryCondition)}
                    </td>
                    <td className="px-3 py-2">
                      <span className="retro-badge bg-retro-tangerine px-1.5 py-0.5 text-[10px] font-bold text-retro-ink">
                        {String(ep.severity)}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right text-retro-ink">{String(ep.steps)}</td>
                    <td className="px-3 py-2 text-right text-retro-muted">
                      {String(ep.detectionMethod)}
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
