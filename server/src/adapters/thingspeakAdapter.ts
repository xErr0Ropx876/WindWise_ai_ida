import { env } from "../config/env.js";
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

export interface ThingSpeakFeedRaw {
  created_at: string;
  entry_id: number;
  field1?: string | null;
  field2?: string | null;
  field3?: string | null;
  field4?: string | null;
  field5?: string | null;
  field6?: string | null;
  field7?: string | null;
  field8?: string | null;
}

export interface ThingSpeakResponseRaw {
  channel?: {
    id?: number;
    name?: string;
    last_entry_id?: number;
    [key: string]: unknown;
  };
  feeds?: ThingSpeakFeedRaw[];
}

export interface NormalizedSensorPayload {
  sourceId: string;
  sourceType: SourceClassification;
  farmId: string;
  turbineId: string;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  originalRecordId: string;
  values: Record<string, number | null>;
  units: Record<string, string>;
  qualityFlags: string[];
  validationStatus: "VALID" | "FLAGGED" | "PARTIAL";
  freshnessStatus: "LIVE" | "STALE" | "HISTORICAL";
  provenance: string;
}

const STALE_THRESHOLD_MS = 15 * 60 * 1000;

function parseOptionalNumber(val: string | null | undefined): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

export class ThingSpeakAdapter
  implements DataSourceAdapter<ThingSpeakResponseRaw, NormalizedSensorPayload>
{
  private readonly channelId: string;
  private readonly sourceId = "thingspeak_wind_3596991";

  constructor(channelId: string = env.THINGSPEAK_CHANNEL_ID) {
    this.channelId = channelId;
  }

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "ThingSpeak Public Wind Monitor (Ch. 3596991)",
      provider: "MathWorks ThingSpeak",
      sourceClassification: SourceClassification.SIMULATED_TELEMETRY,
      endpointUrl: `https://api.thingspeak.com/channels/${this.channelId}/feeds.json`,
      authType: "none",
      requestQuota: "Public read channel (1-min simulated telemetry, non-commercial test feed)",
      availableVariables: [
        "wind_speed_ms",
        "rotor_speed_rpm",
        "active_power_kw",
        "gearbox_temp_c",
        "vibration_mms",
        "pitch_angle_deg",
        "yaw_error_deg",
        "health_index",
      ],
      license: "Public ThingSpeak Channel",
      notes:
        "SIMULATED PUBLIC TELEMETRY: Useful for API ingestion and telemetry anomaly testing, NOT a verified live commercial wind farm.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    return { authenticated: true, status: "CONNECTED", message: "Public read channel (no API key required)." };
  }

  async connect() {
    const url = `https://api.thingspeak.com/channels/${this.channelId}/feeds.json?results=1`;
    try {
      const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 10000, maxRetries: 1 });
      const data = (await response.json()) as ThingSpeakResponseRaw;
      const check = this.validate(data);
      return {
        ok: check.ok,
        httpStatus: response.status,
        responseTimeMs,
        error: check.ok ? undefined : check.errors.join("; "),
      };
    } catch (err) {
      return {
        ok: false,
        responseTimeMs: 0,
        error: err instanceof Error ? err.message : "Connection failed",
      };
    }
  }

  async fetchLatest(options?: FetchOptions) {
    const results = Math.min(options?.limit ?? 100, 8000);
    const params = new URLSearchParams({ results: String(results) });
    if (options?.since) {
      params.set("start", options.since.toISOString());
    }
    const url = `https://api.thingspeak.com/channels/${this.channelId}/feeds.json?${params.toString()}`;
    const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 12000, maxRetries: 2 });
    const raw = (await response.json()) as ThingSpeakResponseRaw;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  async fetchHistorical(options: FetchOptions) {
    const params = new URLSearchParams({ results: String(Math.min(options.limit ?? 500, 8000)) });
    if (options.start) params.set("start", options.start.toISOString());
    if (options.end) params.set("end", options.end.toISOString());
    const url = `https://api.thingspeak.com/channels/${this.channelId}/feeds.json?${params.toString()}`;
    const { response, responseTimeMs } = await fetchWithBackoff(url, { timeoutMs: 12000, maxRetries: 2 });
    const raw = (await response.json()) as ThingSpeakResponseRaw;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  validate(raw: ThingSpeakResponseRaw): { ok: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!raw || typeof raw !== "object") {
      errors.push("Response payload is not a JSON object.");
      return { ok: false, errors };
    }
    if (!raw.channel || !raw.channel.id) {
      errors.push("Missing channel metadata in ThingSpeak response.");
    }
    if (!Array.isArray(raw.feeds)) {
      errors.push("Missing feeds array in ThingSpeak response.");
    }
    return { ok: errors.length === 0, errors };
  }

  normalize(raw: ThingSpeakResponseRaw): AdapterValidationResult<NormalizedSensorPayload> {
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

    const feeds = raw.feeds ?? [];
    const records: NormalizedSensorPayload[] = [];
    let rejectedCount = 0;
    const errors: string[] = [];
    const now = Date.now();
    let latestTs: Date | undefined;

    for (const feed of feeds) {
      const ts = new Date(feed.created_at);
      if (Number.isNaN(ts.getTime())) {
        rejectedCount++;
        continue;
      }

      const windSpeed = parseOptionalNumber(feed.field1);
      const rotorSpeed = parseOptionalNumber(feed.field2);
      const powerKw = parseOptionalNumber(feed.field3);
      const gearboxTemp = parseOptionalNumber(feed.field4);
      const vibration = parseOptionalNumber(feed.field5);
      const bladePitch = parseOptionalNumber(feed.field6);
      const yawError = parseOptionalNumber(feed.field7);
      const healthIndex = parseOptionalNumber(feed.field8);

      if (windSpeed === null && powerKw === null) {
        rejectedCount++;
        continue;
      }

      const flags: string[] = ["SIMULATED_PUBLIC_TELEMETRY"];
      if (windSpeed !== null && (windSpeed < 0 || windSpeed > 50)) flags.push("OUT_OF_RANGE_WIND");
      if (powerKw !== null && powerKw < 0) flags.push("NEGATIVE_POWER");
      const ageMs = now - ts.getTime();
      const freshness: "LIVE" | "STALE" = ageMs <= STALE_THRESHOLD_MS ? "LIVE" : "STALE";
      if (freshness === "STALE") flags.push("STALE_OBSERVATION");

      if (!latestTs || ts > latestTs) {
        latestTs = ts;
      }

      records.push({
        sourceId: this.sourceId,
        sourceType: SourceClassification.SIMULATED_TELEMETRY,
        farmId: `thingspeak_ch_${this.channelId}`,
        turbineId: `ThingSpeak_${this.channelId}_SimTurbine`,
        observationTimestamp: ts,
        ingestionTimestamp: new Date(),
        originalRecordId: String(feed.entry_id),
        values: {
          wind_speed_ms: windSpeed,
          rotor_speed_rpm: rotorSpeed,
          active_power_kw: powerKw,
          gearbox_temp_c: gearboxTemp,
          vibration_mms: vibration,
          pitch_angle_deg: bladePitch,
          yaw_error_deg: yawError,
          health_index: healthIndex,
        },
        units: {
          wind_speed_ms: "m/s",
          rotor_speed_rpm: "RPM",
          active_power_kw: "kW",
          gearbox_temp_c: "degC",
          vibration_mms: "mm/s",
          pitch_angle_deg: "deg",
          yaw_error_deg: "deg",
          health_index: "0-100",
        },
        qualityFlags: flags,
        validationStatus: flags.some((f) => f.startsWith("OUT_OF_RANGE")) ? "FLAGGED" : "VALID",
        freshnessStatus: freshness,
        provenance: `ThingSpeak Channel ${this.channelId} (${raw.channel?.name ?? "Wind Turbine Health Monitor"}) — SIMULATED PUBLIC TELEMETRY`,
      });
    }

    const overallFreshness: "LIVE" | "STALE" | "UNKNOWN" = !latestTs
      ? "UNKNOWN"
      : now - latestTs.getTime() <= STALE_THRESHOLD_MS
      ? "LIVE"
      : "STALE";

    return {
      valid: records.length > 0,
      records,
      rejectedCount,
      errors,
      latestObservationAt: latestTs,
      freshnessStatus: overallFreshness,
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
    const { raw, responseTimeMs } = await this.fetchLatest({ limit: 1 });
    const norm = this.normalize(raw);
    const freshness = norm.freshnessStatus === "LIVE" ? "LIVE" : "STALE";
    return {
      sourceId: this.sourceId,
      connectionStatus: freshness === "LIVE" ? "CONNECTED" : "STALE",
      freshnessStatus: freshness,
      latestObservationAt: norm.latestObservationAt,
      responseTimeMs,
      error:
        freshness === "STALE" && norm.latestObservationAt
          ? `Channel feed is stale; latest observation is ${norm.latestObservationAt.toISOString()}.`
          : undefined,
    };
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
