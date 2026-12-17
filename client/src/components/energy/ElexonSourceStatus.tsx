import { ElexonStatusResponse } from "../../types/energy.types";
import { SyncArrowsIcon } from "../retro/RetroIcons";
import { SourceBadge } from "../SourceBadge";

interface Props {
  status: ElexonStatusResponse | undefined;
  onRefresh: () => void;
  refreshing: boolean;
}

export function ElexonSourceStatus({ status, onRefresh, refreshing }: Props) {
  const badgeColor =
    status?.connectionStatus === "CONNECTED"
      ? "bg-retro-mint text-retro-ink"
      : status?.connectionStatus === "STALE"
      ? "bg-retro-yellow text-retro-ink"
      : "bg-retro-coral text-retro-ink";

  return (
    <div className="retro-card flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-serif text-base font-bold text-retro-ink">
            {status?.provider ?? "Elexon BMRS"} — {status?.region ?? "Great Britain"}
          </span>
          <SourceBadge type="REGIONAL_ENERGY" />
          <span className={`retro-badge px-2 py-0.5 font-mono text-[10px] font-bold ${badgeColor}`}>
            {status?.available ? status.connectionStatus : "ELEXON DATA UNAVAILABLE"}
          </span>
        </div>
        <div className="flex flex-wrap gap-4 font-mono text-[11px] text-retro-muted">
          <span>Freshness: {status?.freshnessStatus ?? "UNKNOWN"}</span>
          <span>
            Last Sync: {status?.lastSyncAt ? new Date(status.lastSyncAt).toISOString() : "NEVER"}
          </span>
          <span>
            Latest Observation:{" "}
            {status?.latestObservationAt
              ? new Date(status.latestObservationAt).toISOString()
              : "NONE"}
          </span>
        </div>
        {status?.lastError && (
          <div className="font-mono text-[11px] font-semibold text-red-700">{status.lastError}</div>
        )}
      </div>

      <button
        type="button"
        disabled={refreshing}
        onClick={onRefresh}
        className="retro-btn inline-flex items-center gap-1.5 bg-retro-mint px-3.5 py-2 text-xs font-bold text-retro-ink hover:bg-retro-teal disabled:opacity-50"
      >
        <SyncArrowsIcon className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
        {refreshing ? "Syncing..." : "Refresh Elexon"}
      </button>
    </div>
  );
}
