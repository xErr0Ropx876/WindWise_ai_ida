import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { SyncArrowsIcon } from "../components/retro/RetroIcons";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { ApiError, apiRequest } from "../services/apiClient";
import { DataSourceRecord } from "../types/api";

export function DataSourceManagerPage() {
  const qc = useQueryClient();
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const sourcesQuery = useQuery({
    queryKey: ["data-sources"],
    queryFn: () =>
      apiRequest<{ count: number; sources: Array<DataSourceRecord & Record<string, unknown>> }>(
        "/api/sources"
      ),
  });

  const syncMutation = useMutation({
    mutationFn: (sourceId: string) =>
      apiRequest<Record<string, unknown>>(`/api/sources/${encodeURIComponent(sourceId)}/sync`, {
        method: "POST",
        body: JSON.stringify({ mode: "latest" }),
      }),
    onSuccess: (res) => {
      setSyncMessage(
        `Synced ${String(res.sourceId)}: fetched ${String(res.recordsFetched)}, inserted ${String(
          res.recordsInserted
        )}, duplicates skipped ${String(res.duplicatesSkipped)} (${String(res.connectionStatus)}).`
      );
      qc.invalidateQueries({ queryKey: ["data-sources"] });
      qc.invalidateQueries({ queryKey: ["dashboard-summary"] });
    },
    onError: (err) => {
      setSyncMessage(err instanceof ApiError ? `${err.errorCode}: ${err.message}` : "Sync failed.");
    },
  });

  if (sourcesQuery.isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading configured data sources...
      </div>
    );
  }

  if (sourcesQuery.error || !sourcesQuery.data) {
    return (
      <EmptyStateBanner
        code="SOURCE UNAVAILABLE"
        detail="Could not load data source registry from backend."
      />
    );
  }

  const sources = sourcesQuery.data.sources;

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
          ROUTE // /SOURCES
        </div>
        <h1 className="font-serif text-3xl font-bold text-retro-ink">
          Data Source <em className="italic">Manager</em>
        </h1>
        <p className="mt-1 text-xs text-retro-muted">
          External API connections, authentication status, observation freshness, and incremental sync controls.
        </p>
      </div>

      {syncMessage && (
        <div className="retro-card bg-retro-sky px-4 py-2.5 font-mono text-xs font-semibold text-retro-ink">
          {syncMessage}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {sources.map((src) => {
          const titleColor =
            src.connectionStatus === "CONNECTED"
              ? "mint"
              : src.connectionStatus === "STALE"
              ? "yellow"
              : "coral";

          const statusBg =
            src.connectionStatus === "CONNECTED"
              ? "bg-retro-mint"
              : src.connectionStatus === "STALE"
              ? "bg-retro-yellow"
              : "bg-retro-coral";

          return (
            <RetroWindow
              key={src.sourceId}
              title={src.name}
              subtitle={src.provider}
              color={titleColor}
              rightSlot={
                <div className="flex flex-wrap items-center gap-1.5">
                  <SourceBadge type={src.sourceClassification} />
                  <span
                    className={`retro-badge px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink ${statusBg}`}
                  >
                    {src.connectionStatus}
                  </span>
                </div>
              }
            >
              <div className="grid grid-cols-2 gap-2 text-xs text-retro-ink">
                <div>
                  <span className="font-mono text-[11px] text-retro-muted">Freshness:</span>{" "}
                  <span className="font-mono font-bold">{src.freshnessStatus}</span>
                </div>
                <div>
                  <span className="font-mono text-[11px] text-retro-muted">Response:</span>{" "}
                  <span className="font-mono font-bold">
                    {src.lastResponseTimeMs ? `${String(src.lastResponseTimeMs)} ms` : "—"}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="font-mono text-[11px] text-retro-muted">Latest Observation:</span>{" "}
                  <span className="font-mono">
                    {src.latestObservationAt
                      ? new Date(src.latestObservationAt).toISOString()
                      : "NONE"}
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="font-mono text-[11px] text-retro-muted">Last Sync:</span>{" "}
                  <span className="font-mono">
                    {src.lastSyncAt ? new Date(src.lastSyncAt).toISOString() : "NEVER"}
                  </span>
                </div>
              </div>

              {src.lastError && (
                <div className="mt-3 rounded-[4px] border border-retro-ink bg-retro-yellow/60 px-3 py-1.5 font-mono text-[11px] text-retro-ink">
                  {src.lastError}
                </div>
              )}

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-retro-ink/20 pt-3">
                <span className="truncate font-mono text-[10px] text-retro-muted">
                  {String(src.endpointUrl ?? "")}
                </span>
                <button
                  type="button"
                  disabled={syncMutation.isPending}
                  onClick={() => syncMutation.mutate(src.sourceId)}
                  className="retro-btn inline-flex shrink-0 items-center gap-1.5 bg-retro-paper px-3 py-1.5 text-xs font-bold text-retro-ink hover:bg-retro-mint disabled:opacity-50"
                >
                  <SyncArrowsIcon
                    className={`h-3.5 w-3.5 ${syncMutation.isPending ? "animate-spin" : ""}`}
                  />
                  Sync Latest
                </button>
              </div>
            </RetroWindow>
          );
        })}
      </div>
    </div>
  );
}
