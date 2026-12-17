import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
  const [selectedSource, setSelectedSource] = useState<string>("open_meteo_weather");

  const { data, isLoading, error } = useQuery({
    queryKey: ["weather-analytics", selectedSource],
    queryFn: () =>
      apiRequest<{
        count: number;
        availableSources?: string[];
        statusMessage: string | null;
        records: WeatherRecord[];
      }>(
        `/api/analytics/weather?limit=96${
          selectedSource ? `&sourceId=${encodeURIComponent(selectedSource)}` : ""
        }`
      ),
  });

  useEffect(() => {
    if (
      data &&
      data.count === 0 &&
      data.availableSources &&
      data.availableSources.length > 0 &&
      !data.availableSources.includes(selectedSource)
    ) {
      setSelectedSource(data.availableSources[0]);
    }
  }, [data, selectedSource]);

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

  const availableSources = data.availableSources ?? [];
  if (data.count === 0 && availableSources.length === 0) {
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

  const activeSourceLabel =
    selectedSource === "nlr_india_wind_toolkit"
      ? "NLR India Wind Toolkit (2014 WRF Modelled) — Muppandal, India"
      : "Open-Meteo Observations & 48h Forecast — Kelmarsh Coordinates";

  const chartData = [...data.records].reverse().map((r) => {
    const iso = new Date(r.observationTimestamp).toISOString();
    return {
      // Include year (YYYY-MM-DD HH:mm) so historical 2014 and current 2026 dates are never ambiguous
      time: `${iso.slice(0, 10)} ${iso.slice(11, 16)}`,
      ws10: r.windSpeed10mMs,
      ws80: r.windSpeed80mMs,
      tempC: r.temperature2mC,
    };
  });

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
        <div className="flex flex-wrap items-center gap-2">
          {availableSources.length > 1 && (
            <div className="flex gap-1.5">
              {availableSources.map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSelectedSource(src)}
                  className={`retro-btn px-2.5 py-1 font-mono text-[10px] font-bold uppercase ${
                    selectedSource === src ? "bg-retro-mint text-retro-ink" : "bg-retro-paper text-retro-muted"
                  }`}
                >
                  {src === "nlr_india_wind_toolkit" ? "NLR India (2014)" : "Open-Meteo (Kelmarsh)"}
                </button>
              ))}
            </div>
          )}
          <SourceBadge type="MODELLED_WEATHER" />
          <SourceBadge type="WEATHER_FORECAST" />
        </div>
      </div>

      <RetroWindow
        title="MET://WIND_SHEAR_PROFILE_10M_VS_80M"
        subtitle={`Wind Speed Profile — ${activeSourceLabel}`}
        color="sky"
        rightSlot={<WeatherVaneIcon className="h-4 w-4 text-retro-ink" />}
        bodyClassName="h-80 p-4"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#D6CFC2" />
            <XAxis
              dataKey="time"
              stroke="#141413"
              fontSize={10}
              fontFamily="JetBrains Mono"
              minTickGap={48}
            />
            <YAxis stroke="#141413" fontSize={11} fontFamily="JetBrains Mono" unit=" m/s" width={64} />
            <Tooltip
              labelFormatter={(lbl) => `${lbl} UTC`}
              contentStyle={{
                backgroundColor: "#FFFDF8",
                border: "1.5px solid #141413",
                boxShadow: "3px 3px 0px #141413",
                fontFamily: "JetBrains Mono",
                fontSize: "11px",
              }}
            />
            <Legend wrapperStyle={{ fontSize: "11px", fontFamily: "JetBrains Mono" }} />
            <Line
              type="monotone"
              dataKey="ws80"
              name="Wind 80m (m/s)"
              stroke="#2563EB"
              strokeWidth={2}
              dot={false}
            />
            {chartData.some((d) => d.ws10 !== undefined && d.ws10 !== null) && (
              <Line
                type="monotone"
                dataKey="ws10"
                name="Wind 10m (m/s)"
                stroke="#16A34A"
                strokeWidth={2}
                dot={false}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      </RetroWindow>

      <RetroWindow title="MET://WEATHER_OBSERVATIONS_UTC" color="neutral">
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
