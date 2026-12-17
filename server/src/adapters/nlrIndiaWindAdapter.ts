import { env } from "../config/env.js";
import { DataSourceModel } from "../models/index.js";
import { SourceClassification } from "../types/sourceTypes.js";
import { fetchWithBackoff } from "./httpClient.js";
import { NormalizedWeatherPayload } from "./openMeteoAdapter.js";
import {
  AdapterStatusReport,
  AdapterValidationResult,
  AuthCheckResult,
  DataSourceAdapter,
  FetchOptions,
  SourceMetadata,
} from "./types.js";

// Representative Gujarat / Tamil Nadu wind corridor coordinate when caller does not specify
const DEFAULT_INDIA_SITE = {
  locationId: "muppandal_tn_india",
  latitude: 8.26,
  longitude: 77.55,
};

export class NlrIndiaWindAdapter implements DataSourceAdapter<string, NormalizedWeatherPayload> {
  private readonly sourceId = "nlr_india_wind_toolkit";
  private readonly endpoint =
    "https://developer.nlr.gov/api/wind-toolkit/v2/wind/india-wind-download.csv";

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "NLR India Wind Toolkit (Modelled Resource)",
      provider: "National Laboratory of the Rockies (NLR / NREL)",
      sourceClassification: SourceClassification.MODELLED_WEATHER,
      endpointUrl: this.endpoint,
      authType: "api_key",
      requestQuota: "Registered developer.nlr.gov API key (1,000 req/hour default)",
      availableVariables: [
        "wind_speed_80m_ms",
        "wind_direction_80m_deg",
        "temperature_80m_c",
        "air_pressure_100m_hpa",
      ],
      license: "US DOE / NLR Open Data",
      notes: "Modelled historical WRF wind-resource data (3 km, 5-min, 40/80/100/120 m); not live SCADA.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    if (!env.NLR_API_KEY) {
      return {
        authenticated: false,
        status: "UNCONFIGURED",
        message: "NLR_API_KEY is not configured.",
      };
    }
    return { authenticated: true, status: "CONNECTED" };
  }

  async connect() {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      return { ok: false, responseTimeMs: 0, error: auth.message };
    }
    return { ok: true, responseTimeMs: 0 };
  }

  async fetchLatest(options?: FetchOptions) {
    return this.fetchHistorical(options ?? {});
  }

  async fetchHistorical(options: FetchOptions) {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      throw new Error(auth.message ?? "Missing NLR_API_KEY");
    }
    const lat = options.latitude ?? DEFAULT_INDIA_SITE.latitude;
    const lon = options.longitude ?? DEFAULT_INDIA_SITE.longitude;
    const params = new URLSearchParams({
      api_key: env.NLR_API_KEY,
      wkt: `POINT(${lon} ${lat})`,
      names: "2014",
      attributes: "windspeed_80m,winddirection_80m,temperature_80m,pressure_100m",
      interval: "60",
      utc: "true",
      email: "research@windwise.org",
    });
    const { response, responseTimeMs } = await fetchWithBackoff(`${this.endpoint}?${params.toString()}`, {
      timeoutMs: 25000,
      maxRetries: 1,
    });
    const raw = await response.text();
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  validate(raw: string): { ok: boolean; errors: string[] } {
    if (!raw || typeof raw !== "string" || !raw.includes("Year")) {
      return { ok: false, errors: ["Invalid or empty CSV response from NLR India Wind Toolkit."] };
    }
    return { ok: true, errors: [] };
  }

  normalize(raw: string, options?: FetchOptions): AdapterValidationResult<NormalizedWeatherPayload> {
    const check = this.validate(raw);
    if (!check.ok) {
      return { valid: false, records: [], rejectedCount: 0, errors: check.errors, freshnessStatus: "UNKNOWN" };
    }
    const lines = raw.trim().split(/\r?\n/);
    const headerIdx = lines.findIndex((l) => l.startsWith("Year,"));
    if (headerIdx === -1) {
      return { valid: false, records: [], rejectedCount: 0, errors: ["Missing CSV header row."], freshnessStatus: "UNKNOWN" };
    }

    const headers = lines[headerIdx].split(",").map((h) => h.trim().toLowerCase());
    const lat = options?.latitude ?? DEFAULT_INDIA_SITE.latitude;
    const lon = options?.longitude ?? DEFAULT_INDIA_SITE.longitude;
    const locationId = options?.locationId ?? DEFAULT_INDIA_SITE.locationId;
    const records: NormalizedWeatherPayload[] = [];
    let rejectedCount = 0;
    let latestTs: Date | undefined;

    for (let i = headerIdx + 1; i < Math.min(lines.length, headerIdx + 501); i++) {
      const cols = lines[i].split(",");
      if (cols.length < 5) {
        rejectedCount++;
        continue;
      }
      const year = Number(cols[0]);
      const month = Number(cols[1]);
      const day = Number(cols[2]);
      const hour = Number(cols[3]);
      const minute = Number(cols[4]);
      const ts = new Date(Date.UTC(year, month - 1, day, hour, minute));
      if (Number.isNaN(ts.getTime())) {
        rejectedCount++;
        continue;
      }
      if (!latestTs || ts > latestTs) latestTs = ts;

      const rowMap: Record<string, number | undefined> = {};
      headers.forEach((h, idx) => {
        const val = Number(cols[idx]);
        if (Number.isFinite(val)) rowMap[h] = val;
      });

      records.push({
        sourceId: this.sourceId,
        sourceType: SourceClassification.MODELLED_WEATHER,
        locationId,
        latitude: lat,
        longitude: lon,
        observationTimestamp: ts,
        ingestionTimestamp: new Date(),
        windSpeed80mMs: rowMap["wind speed at 80m (m/s)"] ?? rowMap["windspeed_80m"],
        windDirection80mDeg: rowMap["wind direction at 80m (deg)"] ?? rowMap["winddirection_80m"],
        temperature2mC:
          rowMap["temperature at 80m (c)"] ??
          rowMap["air temperature at 2m (c)"] ??
          rowMap["temperature_80m"] ??
          rowMap["temperature_2m"],
        surfacePressureHpa:
          rowMap["air pressure at 100m (pa)"] !== undefined
            ? rowMap["air pressure at 100m (pa)"] / 100
            : rowMap["surface air pressure (pa)"] !== undefined
            ? rowMap["surface air pressure (pa)"] / 100
            : undefined,
        units: { wind_speed_ms: "m/s", wind_direction_deg: "deg", temperature_c: "degC" },
        validationStatus: "VALID",
        freshnessStatus: "HISTORICAL",
        provenance: "NLR India Wind Toolkit (Modelled WRF Resource)",
      });
    }

    return {
      valid: records.length > 0,
      records,
      rejectedCount,
      errors: [],
      latestObservationAt: latestTs,
      freshnessStatus: "HISTORICAL",
    };
  }

  async getStatus(): Promise<AdapterStatusReport> {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      return {
        sourceId: this.sourceId,
        connectionStatus: "UNCONFIGURED",
        freshnessStatus: "UNKNOWN",
        error: auth.message,
      };
    }
    return {
      sourceId: this.sourceId,
      connectionStatus: "CONNECTED",
      freshnessStatus: "HISTORICAL",
    };
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
