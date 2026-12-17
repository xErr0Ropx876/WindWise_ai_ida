import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { ElexonSourceStatus } from "../components/energy/ElexonSourceStatus";
import { EnergyTrendChart } from "../components/energy/EnergyTrendChart";
import { FuelComparisonChart } from "../components/energy/FuelComparisonChart";
import { FuelGenerationChart } from "../components/energy/FuelGenerationChart";
import { WindGenerationCard } from "../components/energy/WindGenerationCard";
import { WarningTriangleIcon } from "../components/retro/RetroIcons";
import { elexonService } from "../services/elexon.service";

export function RegionalEnergyIntelligence() {
  const qc = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["elexon-status"],
    queryFn: () => elexonService.getStatus(),
  });

  const currentQuery = useQuery({
    queryKey: ["elexon-current"],
    queryFn: () => elexonService.getCurrent(false),
  });

  const windQuery = useQuery({
    queryKey: ["elexon-wind"],
    queryFn: () => elexonService.getWind(),
  });

  const syncMutation = useMutation({
    mutationFn: () => elexonService.syncNow(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["elexon-status"] });
      qc.invalidateQueries({ queryKey: ["elexon-current"] });
      qc.invalidateQueries({ queryKey: ["elexon-wind"] });
    },
  });

  const isLoading = currentQuery.isLoading || windQuery.isLoading;
  const isError = currentQuery.error || windQuery.error;

  return (
    <div className="space-y-6">
      <div>
        <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
          ROUTE // /REGIONAL-ENERGY
        </div>
        <h1 className="font-serif text-3xl font-bold text-retro-ink">
          Regional Energy <em className="italic">Intelligence</em> — Great Britain
        </h1>
        <p className="mt-1 text-xs text-retro-muted">
          National Great Britain grid-level electricity generation by fuel type from Elexon BMRS (distinct from individual turbine SCADA).
        </p>
      </div>

      <ElexonSourceStatus
        status={statusQuery.data}
        onRefresh={() => syncMutation.mutate()}
        refreshing={syncMutation.isPending}
      />

      {currentQuery.data?.isCached && (
        <div className="retro-card flex items-center gap-2.5 bg-retro-yellow px-4 py-2.5 text-xs font-medium text-retro-ink">
          <WarningTriangleIcon className="h-4 w-4 shrink-0 text-retro-ink" />
          <span className="font-mono text-[11px]">
            Cached Elexon snapshot displayed (retrieved{" "}
            {currentQuery.data.retrievedAt
              ? new Date(currentQuery.data.retrievedAt).toISOString()
              : "unknown"}
            ). {currentQuery.data.cacheWarning ?? ""}
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
          Retrieving Elexon BMRS grid generation data...
        </div>
      ) : isError ? (
        <EmptyStateBanner
          code="SOURCE UNAVAILABLE"
          detail="ELEXON DATA UNAVAILABLE — Unable to reach Elexon BMRS public API or backend cache."
        />
      ) : (
        <>
          <WindGenerationCard
            wind={windQuery.data?.currentWind ?? null}
            latestObservationAt={windQuery.data?.latestObservationAt ?? null}
          />

          <div className="grid gap-4 lg:grid-cols-2">
            <FuelGenerationChart records={currentQuery.data?.records ?? []} />
            <EnergyTrendChart history={windQuery.data?.history ?? []} />
          </div>

          <FuelComparisonChart fuels={currentQuery.data?.records ?? []} />
        </>
      )}
    </div>
  );
}
