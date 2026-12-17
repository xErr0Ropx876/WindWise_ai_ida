import { ElexonFuelRecord } from "../../types/energy.types";
import { TurbineIcon } from "../retro/RetroIcons";
import { RetroKpiTile, RetroWindow } from "../retro/RetroWindow";

interface Props {
  wind: ElexonFuelRecord | null;
  latestObservationAt: string | null;
}

export function WindGenerationCard({ wind, latestObservationAt }: Props) {
  if (!wind) {
    return (
      <div className="retro-card bg-retro-yellow/50 p-4 font-mono text-xs font-semibold text-retro-ink">
        NO GENERATION DATA AVAILABLE for Great Britain WIND category.
      </div>
    );
  }

  return (
    <RetroWindow
      title="ELEXON://GB_WIND_GENERATION_NOW"
      subtitle="Great Britain Grid Wind Generation (Elexon BMRS)"
      color="mint"
      rightSlot={
        <div className="flex items-center gap-2">
          <TurbineIcon className="h-3.5 w-3.5 text-retro-ink" />
          <span className="retro-badge bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
            Dataset: {wind.dataset}
          </span>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <RetroKpiTile
          label="Current Wind Output"
          value={`${wind.currentUsage?.toLocaleString() ?? "—"} MW`}
          subtext={`${wind.currentPercentage?.toFixed(2) ?? "—"}% of GB mix`}
          accentBg="bg-retro-mint/35"
        />
        <RetroKpiTile
          label="Half-Hour Usage"
          value={`${wind.halfHourUsage?.toLocaleString() ?? "—"} MW`}
          subtext={`${wind.halfHourPercentage?.toFixed(2) ?? "—"}% share`}
        />
        <RetroKpiTile
          label="24-Hour Total (Reported)"
          value={wind.twentyFourHourUsage?.toLocaleString() ?? "—"}
          subtext={`${wind.twentyFourHourPercentage?.toFixed(2) ?? "—"}% 24h share`}
        />
        <div className="retro-card p-3.5">
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-retro-muted">
            Timestamps (UTC)
          </div>
          <div className="mt-1.5 font-mono text-[11px] font-semibold text-retro-ink">
            Obs: {latestObservationAt ? new Date(latestObservationAt).toISOString() : "Not supplied"}
          </div>
          <div className="mt-1 font-mono text-[11px] text-retro-muted">
            Ret: {new Date(wind.retrievedAt).toISOString()}
          </div>
        </div>
      </div>
    </RetroWindow>
  );
}
