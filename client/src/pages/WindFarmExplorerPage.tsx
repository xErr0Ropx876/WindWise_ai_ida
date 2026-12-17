import { useQuery } from "@tanstack/react-query";
import "leaflet/dist/leaflet.css";
import { CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { MapRadarIcon } from "../components/retro/RetroIcons";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";
import { SourceClassification } from "../types/api";

interface FarmsResponse {
  registeredFarms: Array<{
    farmId: string;
    name: string;
    country: string;
    latitude: number;
    longitude: number;
    ratedCapacityKw: number;
    turbineCount: number;
    sourceClassification: SourceClassification;
    provenance: string;
  }>;
  historicalReferenceFarms: Array<{
    farmId: string;
    name: string;
    country: string;
    sourceClassification: SourceClassification;
    turbineCount: number;
    ratedCapacityKw: number;
    license: string;
    turbines: Array<Record<string, unknown>>;
  }>;
  statusMessage: string | null;
}

export function WindFarmExplorerPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["wind-farms"],
    queryFn: () => apiRequest<FarmsResponse>("/api/farms"),
  });

  if (isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading wind farm topology...
      </div>
    );
  }
  if (error || !data) {
    return (
      <EmptyStateBanner
        code="SOURCE UNAVAILABLE"
        detail="Could not load wind farm registry from backend."
      />
    );
  }

  const kelmarshRef = data.historicalReferenceFarms[0];
  const kelmarshTurbines = kelmarshRef?.turbines ?? [];
  const hasMapPoints = kelmarshTurbines.length > 0;
  const center: [number, number] = hasMapPoints
    ? [Number(kelmarshTurbines[0].Latitude), Number(kelmarshTurbines[0].Longitude)]
    : [52.4006, -0.9471];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /FARMS
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Wind Farm <em className="italic">Explorer</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Verified geographic coordinates, turbine ratings, hub heights, and data-source provenance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <SourceBadge type="HISTORICAL_OBSERVED" />
          {data.registeredFarms.some((f) => f.sourceClassification === "SIMULATED_TELEMETRY") && (
            <SourceBadge type="SIMULATED_TELEMETRY" />
          )}
        </div>
      </div>

      {/* Registered Operational / External Sources */}
      <RetroWindow
        title={`REG://EXTERNAL_AND_OPERATIONAL_FARMS (${data.registeredFarms.length})`}
        color="peach"
      >
        {data.registeredFarms.length === 0 ? (
          <EmptyStateBanner
            code="NO DATA AVAILABLE"
            detail="No external wind farms or telemetry sites registered yet. Sync a data source in Data Source Manager to register verified metadata."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.registeredFarms.map((farm) => (
              <div key={farm.farmId} className="retro-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-base font-bold text-retro-ink">{farm.name}</span>
                  <SourceBadge type={farm.sourceClassification} />
                </div>
                <p className="mt-1 text-xs text-retro-muted">{farm.provenance}</p>
                <div className="mt-2.5 inline-block rounded-[3px] border border-retro-ink bg-retro-rowAlt px-2 py-0.5 font-mono text-[11px] font-semibold text-retro-ink">
                  Rated: {farm.ratedCapacityKw} kW | Turbines: {farm.turbineCount}
                </div>
              </div>
            ))}
          </div>
        )}
      </RetroWindow>

      {/* Kelmarsh Historical SCADA Map + Static Table */}
      <RetroWindow
        title="MAP://KELMARSH_WIND_FARM_SCADA"
        subtitle={kelmarshRef?.name ?? "Kelmarsh Wind Farm (Historical SCADA)"}
        color="sky"
        rightSlot={
          <div className="flex items-center gap-2">
            <MapRadarIcon className="h-3.5 w-3.5 text-retro-ink" />
            <span className="retro-badge bg-retro-paper px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
              {kelmarshRef?.license ?? "CC BY 4.0"}
            </span>
          </div>
        }
        bodyClassName="space-y-4 p-5"
      >
        {!hasMapPoints ? (
          <EmptyStateBanner
            code="INFERENCE SERVICE UNAVAILABLE"
            detail="Start Python ML service to load Kelmarsh_WT_static.csv coordinates."
          />
        ) : (
          <>
            <div className="relative h-80 overflow-hidden rounded-[4px] border-[1.5px] border-retro-ink shadow-os">
              <div className="pointer-events-none absolute left-2 top-2 z-[400] rounded-[3px] border border-retro-ink bg-retro-paper/95 px-2 py-0.5 font-mono text-[10px] font-bold text-retro-ink">
                {center[0].toFixed(4)}° N, {center[1].toFixed(4)}° W
              </div>
              <MapContainer center={center} zoom={15} className="h-full w-full">
                <TileLayer
                  attribution="&copy; OpenStreetMap contributors"
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                {kelmarshTurbines.map((t) => (
                  <CircleMarker
                    key={String(t.Title)}
                    center={[Number(t.Latitude), Number(t.Longitude)]}
                    radius={9}
                    pathOptions={{
                      color: "#141413",
                      weight: 2,
                      fillColor: "#9BF0B4",
                      fillOpacity: 0.9,
                    }}
                  >
                    <Popup>
                      <div className="space-y-0.5 font-mono text-xs text-retro-ink">
                        <div className="font-serif text-sm font-bold">{String(t.Title)}</div>
                        <div>
                          {String(t.Manufacturer)} {String(t.Model)} ({String(t["Rated power (kW)"])} kW)
                        </div>
                        <div>Hub Height: {String(t["Hub Height (m)"])} m</div>
                        <div>Elevation: {Number(t["Elevation (m)"]).toFixed(1)} m</div>
                      </div>
                    </Popup>
                  </CircleMarker>
                ))}
              </MapContainer>
            </div>

            <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
              <table className="w-full text-left text-xs">
                <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
                  <tr>
                    <th className="px-3 py-2.5">Turbine</th>
                    <th className="px-3 py-2.5">Model</th>
                    <th className="px-3 py-2.5 text-right">Rated (kW)</th>
                    <th className="px-3 py-2.5 text-right">Hub Height (m)</th>
                    <th className="px-3 py-2.5 text-right">Rotor (m)</th>
                    <th className="px-3 py-2.5 text-right">Coordinates</th>
                    <th className="px-3 py-2.5 text-right">Elevation (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
                  {kelmarshTurbines.map((t, idx) => (
                    <tr
                      key={String(t.Title)}
                      className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}
                    >
                      <td className="px-3 py-2 font-sans font-semibold text-retro-ink">
                        {String(t.Title)}
                      </td>
                      <td className="px-3 py-2 font-sans text-retro-ink">
                        {String(t.Manufacturer)} {String(t.Model)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                        {String(t["Rated power (kW)"])}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-blue-700">
                        {String(t["Hub Height (m)"])}
                      </td>
                      <td className="px-3 py-2 text-right text-retro-ink">
                        {String(t["Rotor Diameter (m)"])}
                      </td>
                      <td className="px-3 py-2 text-right text-retro-ink">
                        {Number(t.Latitude).toFixed(5)}, {Number(t.Longitude).toFixed(5)}
                      </td>
                      <td className="px-3 py-2 text-right text-retro-ink">
                        {Number(t["Elevation (m)"]).toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </RetroWindow>
    </div>
  );
}
