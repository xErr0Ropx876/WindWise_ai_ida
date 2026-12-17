import { useQuery } from "@tanstack/react-query";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyStateBanner } from "../components/EmptyStateBanner";
import { WeatherVaneIcon } from "../components/retro/RetroIcons";
import { RetroWindow } from "../components/retro/RetroWindow";
import { SourceBadge } from "../components/SourceBadge";
import { apiRequest } from "../services/apiClient";
import { SourceClassification } from "../types/api";

interface WeatherRecord {
  _id: string;
  sourceId: string;
  sourceType: SourceClassification;
  locationId: string;
  observationTimestamp: string;
  windSpeed10mMs?: number;
  windSpeed80mMs?: number;
  windDirection80mDeg?: number;
  temperature2mC?: number;
  surfacePressureHpa?: number;
  freshnessStatus: string;
}

export function WeatherIntelligencePage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["weather-analytics"],
    queryFn: () =>
      apiRequest<{ count: number; statusMessage: string | null; records: WeatherRecord[] }>(
        "/api/analytics/weather?limit=96"
      ),
  });

  if (isLoading) {
    return (
      <div className="retro-card inline-block px-4 py-2 font-mono text-xs font-semibold text-retro-ink">
        Loading weather data...
      </div>
    );
  }
  if (error || !data) {
    return (
      <EmptyStateBanner
        code="SOURCE UNAVAILABLE"
        detail="Could not fetch weather records from backend."
      />
    );
  }

  if (data.count === 0) {
    return (
      <div className="space-y-4">
        <h1 className="font-serif text-3xl font-bold text-retro-ink">
          Weather <em className="italic">Intelligence</em>
        </h1>
        <EmptyStateBanner
          code="NO DATA AVAILABLE"
          detail="No Open-Meteo weather observations or forecasts synced yet. Trigger Open-Meteo sync in Data Source Manager."
        />
      </div>
    );
  }

  const chartData = [...data.records].reverse().map((r) => ({
    time: new Date(r.observationTimestamp).toISOString().slice(5, 16),
    ws10: r.windSpeed10mMs,
    ws80: r.windSpeed80mMs,
    tempC: r.temperature2mC,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-widest text-retro-muted">
            ROUTE // /WEATHER
          </div>
          <h1 className="font-serif text-3xl font-bold text-retro-ink">
            Weather <em className="italic">Intelligence</em>
          </h1>
          <p className="mt-1 text-xs text-retro-muted">
            Gridded meteorological observations &amp; forecasts (distinct from turbine nacelle anemometers).
          </p>
        </div>
        <div className="flex gap-2">
          <SourceBadge type="MODELLED_WEATHER" />
          <SourceBadge type="WEATHER_FORECAST" />
        </div>
      </div>

      <RetroWindow
        title="MET://WIND_SHEAR_PROFILE_10M_VS_80M"
        subtitle="Wind Speed Profile (10 m vs 80 m hub-height grid) — Kelmarsh Coordinates"
        color="sky"
        rightSlot={<WeatherVaneIcon className="h-4 w-4 text-retro-ink" />}
        bodyClassName="h-72 p-4"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
            <XAxis dataKey="time" stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" />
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
              dataKey="ws80"
              name="Wind 80m (m/s)"
              stroke="#2563EB"
              strokeWidth={2}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="ws10"
              name="Wind 10m (m/s)"
              stroke="#16A34A"
              strokeWidth={2}
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </RetroWindow>

      <RetroWindow title="MET://OPEN_METEO_OBSERVATIONS_UTC" color="neutral">
        <div className="overflow-x-auto rounded-[4px] border-[1.5px] border-retro-ink">
          <table className="w-full text-left text-xs">
            <thead className="border-b-[1.5px] border-retro-ink bg-retro-parchment font-mono text-[10px] font-bold uppercase tracking-wider text-retro-ink">
              <tr>
                <th className="px-3 py-2.5">Timestamp (UTC)</th>
                <th className="px-3 py-2.5">Classification</th>
                <th className="px-3 py-2.5 text-right">Wind 10m (m/s)</th>
                <th className="px-3 py-2.5 text-right">Wind 80m (m/s)</th>
                <th className="px-3 py-2.5 text-right">Dir 80m (°)</th>
                <th className="px-3 py-2.5 text-right">Temp 2m (°C)</th>
                <th className="px-3 py-2.5 text-right">Pressure (hPa)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-retro-ink/20 font-mono tabular-nums">
              {data.records.slice(0, 24).map((r, idx) => (
                <tr key={r._id} className={idx % 2 === 0 ? "bg-retro-paper" : "bg-retro-rowAlt"}>
                  <td className="px-3 py-2 text-retro-ink">
                    {new Date(r.observationTimestamp).toISOString()}
                  </td>
                  <td className="px-3 py-2 font-sans">
                    <SourceBadge type={r.sourceType} />
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-emerald-700">
                    {r.windSpeed10mMs?.toFixed(2) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-blue-700">
                    {r.windSpeed80mMs?.toFixed(2) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {r.windDirection80mDeg?.toFixed(0) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {r.temperature2mC?.toFixed(1) ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right text-retro-ink">
                    {r.surfacePressureHpa?.toFixed(1) ?? "—"}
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
