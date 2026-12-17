import { useState } from "react";
import { AiResponsePayload } from "../../types/aiAnalytics";
import { RetroKpiTile } from "../retro/RetroWindow";
import { SourceBadge } from "../SourceBadge";
import { SourceClassification } from "../../types/api";
import { AnalyticsCharts } from "./AnalyticsCharts";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { ResponseHeader } from "./ResponseHeader";

interface AIResponseRendererProps {
  response: AiResponsePayload;
  onRegenerate?: () => void;
  regenerating?: boolean;
}

function buildExportMarkdown(res: AiResponsePayload): string {
  const parts: string[] = [
    `# WindWise AI Intelligence Report`,
    `- **Agent:** ${res.agentName ?? "WindWise AI Agent"}`,
    `- **Model:** ${res.modelId ?? "unknown"}`,
    res.query ? `- **Query:** ${res.query}` : "",
    res.generatedAtUtc ? `- **Generated UTC:** ${res.generatedAtUtc}` : "",
    "",
  ].filter(Boolean);

  if (typeof res.answer === "string") {
    parts.push(res.answer);
  }
  if (res.structuredReport) {
    parts.push("## Structured Investigation Report");
    for (const [k, v] of Object.entries(res.structuredReport)) {
      parts.push(`### ${k}\n${v}\n`);
    }
  }
  if (res.extractedParameters) {
    parts.push(
      "## Extracted Simulation Scenario Parameters",
      "```json\n" + JSON.stringify(res.extractedParameters, null, 2) + "\n```"
    );
  }
  return parts.join("\n\n");
}

function extractSummarySnippet(answer?: string, structured?: Record<string, string>): string | null {
  if (structured?.observation) {
    return structured.explanation
      ? `${structured.observation} — ${structured.explanation}`
      : structured.observation;
  }
  if (!answer) return null;
  const cleaned = answer
    .replace(/^#+\s*summary[^\n]*\n+/i, "")
    .split(/\n---\n|\n##+|\n###\s*1\./)[0]
    ?.replace(/^#+\s*[^\n]*\n+/, "")
    .trim();
  if (!cleaned || cleaned.length < 20) return null;
  return cleaned.length > 520 ? `${cleaned.slice(0, 517)}...` : cleaned;
}

const STRUCTURED_FIELD_LABELS: Record<string, string> = {
  observation: "Observation Summary",
  actualMeasuredValues: "Actual Measured Values",
  expectedValues: "Expected Values (ML Baseline)",
  predictionReferences: "Prediction & Model References",
  anomalyEvidence: "Anomaly & Episode Evidence",
  dataSourceTimestamps: "Data Sources & Timestamps",
  explanation: "Engineering Explanation",
  uncertainty: "Uncertainty & Limitations",
  suggestedInvestigation: "Suggested Investigation",
};

function formatStructuredFieldLabel(key: string): string {
  if (STRUCTURED_FIELD_LABELS[key]) return STRUCTURED_FIELD_LABELS[key];
  return key.replace(/([A-Z])/g, " $1").trim();
}

export function AIResponseRenderer({
  response,
  onRegenerate,
  regenerating,
}: AIResponseRendererProps) {
  const [expanded, setExpanded] = useState(true);
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const analytics = response.analytics;
  const summaryText = extractSummarySnippet(response.answer, response.structuredReport);
  const markdownText = buildExportMarkdown(response);

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(markdownText).catch(() => undefined);
    }
  };

  const handleExportMd = () => {
    const blob = new Blob([markdownText], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `windwise_ai_report_${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintPdf = () => {
    window.print();
  };

  const kpis = analytics?.kpis ?? [];
  const fleet = analytics?.fleetComparison ?? [];
  const stats = analytics?.statistics;
  const recs = analytics?.recommendations ?? [];
  const tools = response.toolCallsExecuted ?? [];
  const anomalyItems = analytics?.anomalies?.items ?? [];

  return (
    <section className="overflow-hidden rounded-[6px] border-[1.5px] border-retro-ink bg-retro-paper shadow-os">
      <ResponseHeader
        agentName={String(response.agentName ?? "Scenario Extraction")}
        modelId={String(response.modelId ?? "gemini")}
        query={response.query}
        generatedAtUtc={response.generatedAtUtc}
        status={regenerating ? "ANALYZING" : "COMPLETE"}
        expanded={expanded}
        onToggleExpand={() => setExpanded((v) => !v)}
        onCopy={handleCopy}
        onExportMarkdown={handleExportMd}
        onPrintPdf={handlePrintPdf}
        onRegenerate={onRegenerate}
        regenerating={regenerating}
      />

      {expanded && (
        <div className="space-y-6 p-5">
          {/* 1. Executive Summary */}
          {summaryText && (
            <div className="retro-card bg-retro-rowAlt p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink">
                  Executive Summary
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {analytics?.anomalies && analytics.anomalies.totalMatching > 0 && (
                    <span className="retro-badge bg-retro-yellow px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                      DEVIATION DETECTED ({analytics.anomalies.totalMatching} EPISODES)
                    </span>
                  )}
                  <span className="retro-badge bg-retro-sky px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                    ADVISORY ANALYSIS
                  </span>
                </div>
              </div>
              <MarkdownRenderer content={summaryText} />
            </div>
          )}

          {/* 2. KPI Cards Grid (real grounded tool metrics only) */}
          {kpis.length > 0 && (
            <div>
              <div className="mb-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-retro-muted">
                Key Performance Indicators (Observed / Modelled)
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {kpis.map((kpi) => (
                  <RetroKpiTile
                    key={kpi.label}
                    label={kpi.label}
                    value={`${kpi.value}${kpi.unit ? ` ${kpi.unit}` : ""}`}
                    subtext={
                      <div className="space-y-1">
                        <div>{kpi.description}</div>
                        {kpi.benchmark && (
                          <div className="font-bold text-retro-ink">{kpi.benchmark}</div>
                        )}
                        <div className="pt-0.5">
                          <SourceBadge type={kpi.sourceClassification as SourceClassification} />
                        </div>
                      </div>
                    }
                    accentBg={
                      kpi.tone === "warning"
                        ? "bg-retro-yellow/35"
                        : kpi.tone === "positive"
                        ? "bg-retro-mint/35"
                        : "bg-retro-paper"
                    }
                  />
                ))}
              </div>
            </div>
          )}

          {/* 3. Interactive Real-Data Visualizations */}
          {analytics && <AnalyticsCharts analytics={analytics} />}

          {/* 4. Fleet Comparison Table (if multi-turbine data returned) */}
          {fleet.length > 0 && (
            <div className="space-y-2">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-muted">
                Turbine Performance Comparison ({fleet.length} Turbines)
              </div>
              <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
                <table className="w-full text-left text-xs">
                  <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                    <tr>
                      <th className="px-3 py-2">Turbine</th>
                      <th className="px-3 py-2 text-right">Hub Height</th>
                      <th className="px-3 py-2 text-right">Mean Wind (m/s)</th>
                      <th className="px-3 py-2 text-right">Mean Power (kW)</th>
                      <th className="px-3 py-2 text-right">Total Energy (MWh)</th>
                      <th className="px-3 py-2 text-right">Capacity Factor (%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                    {[...fleet]
                      .sort((a, b) => b.capacityFactorPct - a.capacityFactorPct)
                      .map((row, idx) => (
                        <tr
                          key={row.turbineId}
                          className={
                            analytics?.targetTurbine === row.turbineId
                              ? "bg-retro-yellow/40 font-bold"
                              : idx % 2 === 0
                              ? "bg-retro-paper"
                              : "bg-retro-rowAlt"
                          }
                        >
                          <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                            {row.turbineId}
                          </td>
                          <td className="px-3 py-2 text-right text-retro-ink">
                            {row.hubHeightM ? `${row.hubHeightM} m` : "—"}
                          </td>
                          <td className="px-3 py-2 text-right text-retro-ink">
                            {row.meanWindMs.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right text-retro-ink">
                            {row.meanPowerKw.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                            {row.totalEnergyMwh.toFixed(1)}
                          </td>
                          <td className="px-3 py-2 text-right font-semibold text-blue-700">
                            {row.capacityFactorPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. Statistical Analysis Summary (computed from retrieved numerical series) */}
          {(stats?.powerKw || stats?.windSpeedMs || stats?.predictionError) && (
            <div className="retro-card bg-retro-rowAlt p-4">
              <div className="mb-2.5 font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink">
                Computed Statistical Analysis
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {stats.powerKw && (
                  <div className="rounded-[4px] border border-retro-ink bg-retro-paper p-3 font-mono text-[11px]">
                    <div className="mb-1 font-bold text-blue-700">
                      Active Power (kW) — n={stats.powerKw.n}
                    </div>
                    <div>
                      Mean: {stats.powerKw.mean} | Median: {stats.powerKw.median} | StdDev:{" "}
                      {stats.powerKw.stdDev}
                    </div>
                    <div>
                      Min–Max: {stats.powerKw.min} – {stats.powerKw.max} | IQR: {stats.powerKw.iqr} (Q25{" "}
                      {stats.powerKw.q25}, Q75 {stats.powerKw.q75})
                    </div>
                    <div>
                      Outliers: {stats.powerKw.iqrOutlierCount} (IQR),{" "}
                      {stats.powerKw.zScoreOutlierCount} (|Z|&gt;3)
                    </div>
                  </div>
                )}
                {stats.windSpeedMs && (
                  <div className="rounded-[4px] border border-retro-ink bg-retro-paper p-3 font-mono text-[11px]">
                    <div className="mb-1 font-bold text-emerald-700">
                      Wind Speed (m/s) — n={stats.windSpeedMs.n}
                    </div>
                    <div>
                      Mean: {stats.windSpeedMs.mean} | Median: {stats.windSpeedMs.median} | StdDev:{" "}
                      {stats.windSpeedMs.stdDev}
                    </div>
                    <div>
                      Min–Max: {stats.windSpeedMs.min} – {stats.windSpeedMs.max} | IQR:{" "}
                      {stats.windSpeedMs.iqr}
                    </div>
                    {stats.windPowerCorrelation && (
                      <div>
                        Corr vs Power: Pearson r={stats.windPowerCorrelation.pearsonR}, Spearman rho=
                        {stats.windPowerCorrelation.spearmanRho}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {stats.predictionError && (
                <div className="mt-3 rounded-[4px] border border-retro-ink bg-retro-mint/25 px-3 py-2 font-mono text-[11px] text-retro-ink">
                  <strong>Model Fit (Actual vs Expected, n={stats.predictionError.n}):</strong> MAE{" "}
                  {stats.predictionError.mae} kW | RMSE {stats.predictionError.rmse} kW | R²{" "}
                  {stats.predictionError.r2}
                  {stats.predictionError.wapePct !== null
                    ? ` | WAPE ${stats.predictionError.wapePct}%`
                    : ""}
                </div>
              )}
            </div>
          )}

          {/* 6. Structured Investigation Fields (when Investigation Mode is used) */}
          {response.structuredReport && (
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-muted">
                Structured Investigation Dossier
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {Object.entries(response.structuredReport).map(([k, v]) => (
                  <div key={k} className="retro-card bg-retro-rowAlt p-3.5">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-blue-700">
                      {formatStructuredFieldLabel(k)}
                    </div>
                    <div className="mt-1.5">
                      <MarkdownRenderer content={String(v)} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. Detailed Technical Analysis (Sanitized GFM Markdown) */}
          {typeof response.answer === "string" && (
            <div className="retro-card bg-retro-paper p-5">
              <div className="mb-3 border-b border-retro-ink/20 pb-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-retro-muted">
                Detailed Technical Analysis
              </div>
              <MarkdownRenderer content={response.answer} />
            </div>
          )}

          {/* Extracted Scenario Parameters */}
          {response.extractedParameters && (
            <div className="retro-card bg-retro-yellow/35 p-4">
              <div className="mb-1.5 font-mono text-[11px] font-bold uppercase text-retro-ink">
                Extracted Scenario Parameters (Confirmation Required)
              </div>
              <pre className="overflow-x-auto rounded-[4px] border border-retro-ink bg-retro-paper p-3 font-mono text-xs text-retro-ink">
                {JSON.stringify(response.extractedParameters, null, 2)}
              </pre>
            </div>
          )}

          {/* 7. Actionable Recommendations */}
          {recs.length > 0 && (
            <div className="space-y-2.5">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-retro-muted">
                Auditable Recommendations ({recs.length})
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {recs.map((rec) => (
                  <div key={rec.episodeId} className="retro-card bg-retro-mint/20 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-blue-700">
                        {rec.episodeId} — {rec.turbineId}
                      </span>
                      <span className="retro-badge bg-retro-tangerine px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                        {rec.severity} ({rec.confidence})
                      </span>
                    </div>
                    <div className="mt-1 font-mono text-[11px] text-retro-muted">
                      {rec.measurements}
                    </div>
                    <p className="mt-1.5 font-medium text-retro-ink">{rec.suggestedAction}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 8. Expandable Technical Evidence & Provenance */}
          <div className="rounded-[4px] border-[1.5px] border-retro-ink bg-retro-parchment">
            <button
              type="button"
              onClick={() => setEvidenceOpen((v) => !v)}
              className="flex w-full items-center justify-between px-4 py-2.5 text-left font-mono text-[11px] font-bold uppercase tracking-wider text-retro-ink"
            >
              <span>
                Technical Evidence &amp; Tool Provenance ({tools.length} tool calls,{" "}
                {analytics?.dataSourcesUsed.length ?? 0} datasets)
              </span>
              <span>{evidenceOpen ? "[-]" : "[+]"}</span>
            </button>

            {evidenceOpen && (
              <div className="space-y-3 border-t-[1.5px] border-retro-ink bg-retro-paper p-4 text-xs">
                {analytics && analytics.dataSourcesUsed.length > 0 && (
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                      Verified Data Sources &amp; Methodology
                    </div>
                    <ul className="mt-1 list-disc pl-5 text-retro-ink">
                      {analytics.dataSourcesUsed.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {tools.length > 0 && (
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                      Authorized Tool Calls Executed
                    </div>
                    <div className="mt-1.5 space-y-1.5 font-mono text-[11px]">
                      {tools.map((t, i) => (
                        <div
                          key={`${t.name}-${i}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-retro-ink/30 bg-retro-rowAlt px-2.5 py-1.5"
                        >
                          <span>
                            <strong>{t.name}</strong>({JSON.stringify(t.args)})
                          </span>
                          <span
                            className={`retro-badge px-1.5 py-0.5 text-[10px] font-bold ${
                              t.status === "OK"
                                ? "bg-retro-mint"
                                : t.status === "EMPTY"
                                ? "bg-retro-yellow"
                                : "bg-retro-coral"
                            }`}
                          >
                            {t.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {anomalyItems.length > 0 && (
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase text-retro-muted">
                      Supporting Anomaly Episode Records (Top {anomalyItems.length})
                    </div>
                    <div className="mt-1.5 overflow-x-auto rounded-[4px] border border-retro-ink">
                      <table className="w-full text-left font-mono text-[11px] tabular-nums">
                        <thead className="border-b border-retro-ink bg-retro-parchment text-[10px] uppercase">
                          <tr>
                            <th className="px-2.5 py-1.5">Episode</th>
                            <th className="px-2.5 py-1.5">Turbine</th>
                            <th className="px-2.5 py-1.5">Condition</th>
                            <th className="px-2.5 py-1.5">Severity</th>
                            <th className="px-2.5 py-1.5 text-right">Duration (h)</th>
                            <th className="px-2.5 py-1.5 text-right">Est. Gap (MWh)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-retro-ink/20">
                          {anomalyItems.slice(0, 10).map((ep) => (
                            <tr key={ep.episodeId}>
                              <td className="px-2.5 py-1.5 font-semibold text-blue-700">
                                {ep.episodeId}
                              </td>
                              <td className="px-2.5 py-1.5">{ep.turbineId}</td>
                              <td className="px-2.5 py-1.5 font-sans">{ep.condition}</td>
                              <td className="px-2.5 py-1.5">{ep.severity}</td>
                              <td className="px-2.5 py-1.5 text-right">
                                {ep.durationHours.toFixed(2)}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-bold">
                                {ep.estimatedLossMwh.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
