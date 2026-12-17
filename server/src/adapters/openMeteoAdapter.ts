import { DataSourceModel } from "../models/index.js";
import { SourceClassification } from "../types/sourceTypes.js";
import { fetchWithBackoff } from "./httpClient.js";
import {
  AdapterStatusReport,
  AdapterValidationResult,
  AuthCheckResult,
  DataSourceAdapter,
  FetchOptions,
  SourceMetadata,
} from "./types.js";

// Verified Kelmarsh Wind Farm coordinates from Kelmarsh_WT_static.csv
export const KELMARSH_COORDS = {
  locationId: "kelmarsh_site",
  latitude: 52.400604,
  longitude: -0.947133,
};

export interface OpenMeteoRawResponse {
  latitude?: number;
  longitude?: number;
  current?: {
    time?: string;
    wind_speed_10m?: number;
    wind_direction_10m?: number;
    temperature_2m?: number;
    surface_pressure?: number;
  };
  hourly?: {
    time?: string[];
    wind_speed_10m?: (number | null)[];
    wind_speed_80m?: (number | null)[];
    wind_direction_80m?: (number | null)[];
    wind_gusts_10m?: (number | null)[];
    temperature_2m?: (number | null)[];
    surface_pressure?: (number | null)[];
  };
}

export interface NormalizedWeatherPayload {
  sourceId: string;
  sourceType: SourceClassification;
  locationId: string;
  latitude: number;
  longitude: number;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  windSpeed10mMs?: number;
  windSpeed80mMs?: number;
  windDirection80mDeg?: number;
  windGusts10mMs?: number;
  temperature2mC?: number;
  surfacePressureHpa?: number;
  units: Record<string, string>;
  validationStatus: "VALID" | "FLAGGED";
  freshnessStatus: "LIVE" | "FORECAST" | "HISTORICAL";
  provenance: string;
}

export class OpenMeteoAdapter
  implements DataSourceAdapter<OpenMeteoRawResponse, NormalizedWeatherPayload>
{
  private readonly sourceId = "open_meteo_weather";

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "Open-Meteo Gridded Weather & Forecast",
      provider: "Open-Meteo",
      sourceClassification: SourceClassification.MODELLED_WEATHER,
      endpointUrl: "https://api.open-meteo.com/v1/forecast",
      authType: "none",
      requestQuota: "Non-commercial free tier (fair-use rate limits)",
      availableVariables: [
        "wind_speed_10m_ms",
        "wind_speed_80m_ms",
        "wind_direction_80m_deg",
        "wind_gusts_10m_ms",
        "temperature_2m_c",
        "surface_pressure_hpa",
      ],
      license: "CC BY 4.0 (Open-Meteo / ECMWF / DWD / NOAA)",
      notes:
        "Gridded weather reanalysis/forecast at Kelmarsh coordinates (52.4006, -0.9471). Distinct from turbine nacelle anemometers.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    return { authenticated: true, status: "CONNECTED", message: "No API key required for non-commercial forecast/archive endpoints." };
  }

  private buildForecastUrl(lat: number, lon: number): string {
    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      current: "wind_speed_10m,wind_direction_10m,temperature_2m,surface_pressure",
      hourly: "wind_speed_10m,wind_speed_80m,wind_direction_80m,wind_gusts_10m,temperature_2m,surface_pressure",
      wind_speed_unit: "ms",
      timezone: "UTC",
      forecast_days: "2",
    });
    return `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
  }

  async connect() {
    const url = this.buildForecastUrl(KELMARSH_COORDS.latitude, KELMARSH_COORDS.longitude);
    try {
      const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 10000, maxRetries: 1 });
      const data = (await response.json()) as OpenMeteoRawResponse;
      const check = this.validate(data);
      return { ok: check.ok, httpStatus: response.status, responseTimeMs, error: check.errors.join("; ") || undefined };
    } catch (err) {
      return { ok: false, responseTimeMs: 0, error: err instanceof Error ? err.message : "Connection failed" };
    }
  }

  async fetchLatest(options?: FetchOptions) {
    const lat = options?.latitude ?? KELMARSH_COORDS.latitude;
    const lon = options?.longitude ?? KELMARSH_COORDS.longitude;
    const url = this.buildForecastUrl(lat, lon);
    const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 12000, maxRetries: 2 });
    const raw = (await response.json()) as OpenMeteoRawResponse;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  async fetchHistorical(options: FetchOptions) {
    const lat = options.latitude ?? KELMARSH_COORDS.latitude;
    const lon = options.longitude ?? KELMARSH_COORDS.longitude;
    const startDate = (options.start ?? new Date("2017-01-01T00:00:00Z")).toISOString().slice(0, 10);
    const endDate = (options.end ?? new Date("2017-01-07T00:00:00Z")).toISOString().slice(0, 10);

    const params = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lon),
      start_date: startDate,
      end_date: endDate,
      hourly: "wind_speed_10m,wind_speed_80m,wind_direction_80m,wind_gusts_10m,temperature_2m,surface_pressure",
      wind_speed_unit: "ms",
      timezone: "UTC",
    });
    const url = `https://archive-api.open-meteo.com/v1/archive?${params.toString()}`;
    const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 15000, maxRetries: 2 });
    const raw = (await response.json()) as OpenMeteoRawResponse;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  validate(raw: OpenMeteoRawResponse): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!raw || typeof raw !== "object") {
      errors.push("Open-Meteo response is not an object.");
    } else if (!raw.hourly?.time || !Array.isArray(raw.hourly.time) || raw.hourly.time.length === 0) {
      errors.push("Missing hourly time series in Open-Meteo response.");
    }
    return { ok: errors.length === 0, errors };
  }

  normalize(
    raw: OpenMeteoRawResponse,
    options?: FetchOptions
  ): AdapterValidationResult<NormalizedWeatherPayload> {
    const validation = this.validate(raw);
    if (!validation.ok) {
      return {
        valid: false,
        records: [],
        rejectedCount: 0,
        errors: validation.errors,
        freshnessStatus: "UNKNOWN",
      };
    }

    const lat = raw.latitude ?? options?.latitude ?? KELMARSH_COORDS.latitude;
    const lon = raw.longitude ?? options?.longitude ?? KELMARSH_COORDS.longitude;
    const locationId = options?.locationId ?? KELMARSH_COORDS.locationId;
    const hourly = raw.hourly!;
    const times = hourly.time ?? [];
    const now = Date.now();
    const records: NormalizedWeatherPayload[] = [];
    let rejectedCount = 0;
    let latestObserved: Date | undefined;

    for (let i = 0; i < times.length; i++) {
      const iso = times[i].endsWith("Z") ? times[i] : `${times[i]}:00Z`;
      const ts = new Date(iso);
      if (Number.isNaN(ts.getTime())) {
        rejectedCount++;
        continue;
      }

      const ws10 = hourly.wind_speed_10m?.[i] ?? undefined;
      const ws80 = hourly.wind_speed_80m?.[i] ?? undefined;
      const wd80 = hourly.wind_direction_80m?.[i] ?? undefined;
      const gusts = hourly.wind_gusts_10m?.[i] ?? undefined;
      const temp = hourly.temperature_2m?.[i] ?? undefined;
      const pressure = hourly.surface_pressure?.[i] ?? undefined;

      const isFuture = ts.getTime() > now + 15 * 60 * 1000;
      const isHistoricalArchive = !raw.current && ts.getTime() < now - 24 * 3600 * 1000;

      const sourceType = isFuture
        ? SourceClassification.WEATHER_FORECAST
        : SourceClassification.MODELLED_WEATHER;
      const freshness = isFuture ? "FORECAST" : isHistoricalArchive ? "HISTORICAL" : "LIVE";

      if (!isFuture && (!latestObserved || ts > latestObserved)) {
        latestObserved = ts;
      }

      records.push({
        sourceId: this.sourceId,
        sourceType,
        locationId,
        latitude: lat,
        longitude: lon,
        observationTimestamp: ts,
        ingestionTimestamp: new Date(),
        windSpeed10mMs: ws10 ?? undefined,
        windSpeed80mMs: ws80 ?? undefined,
        windDirection80mDeg: wd80 ?? undefined,
        windGusts10mMs: gusts ?? undefined,
        temperature2mC: temp ?? undefined,
        surfacePressureHpa: pressure ?? undefined,
        units: {
          wind_speed_ms: "m/s",
          wind_direction_deg: "deg",
          temperature_c: "degC",
          surface_pressure_hpa: "hPa",
        },
        validationStatus: "VALID",
        freshnessStatus: freshness,
        provenance: isFuture
          ? `Open-Meteo Forecast API (${lat.toFixed(4)}, ${lon.toFixed(4)})`
          : `Open-Meteo Gridded Weather (${lat.toFixed(4)}, ${lon.toFixed(4)})`,
      });
    }

    return {
      valid: records.length > 0,
      records,
      rejectedCount,
      errors: [],
      latestObservationAt: latestObserved,
      freshnessStatus: latestObserved ? "LIVE" : "FORECAST",
    };
  }

  async getStatus(): Promise<AdapterStatusReport> {
    const conn = await this.connect();
    if (!conn.ok) {
      return {
        sourceId: this.sourceId,
        connectionStatus: "UNAVAILABLE",
        freshnessStatus: "UNKNOWN",
        responseTimeMs: conn.responseTimeMs,
        error: conn.error,
      };
    }
    const { raw, responseTimeMs } = await this.fetchLatest();
    const norm = this.normalize(raw);
    return {
      sourceId: this.sourceId,
      connectionStatus: norm.valid ? "CONNECTED" : "ERROR",
      freshnessStatus: "LIVE",
      latestObservationAt: norm.latestObservationAt,
      responseTimeMs,
    };
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
