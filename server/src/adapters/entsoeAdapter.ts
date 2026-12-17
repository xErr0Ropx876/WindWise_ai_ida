import { env } from "../config/env.js";
import { DataSourceModel } from "../models/index.js";
import { SourceClassification } from "../types/sourceTypes.js";
import { fetchWithBackoff } from "./httpClient.js";
import { NormalizedEnergyPayload } from "./indiaEnergyAtlasAdapter.js";
import {
  AdapterStatusReport,
  AdapterValidationResult,
  AuthCheckResult,
  DataSourceAdapter,
  FetchOptions,
  SourceMetadata,
} from "./types.js";

function formatEntsoeTimestamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    String(date.getUTCFullYear()) +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes())
  );
}

export class EntsoeAdapter implements DataSourceAdapter<string, NormalizedEnergyPayload> {
  private readonly sourceId = "entsoe_transparency";
  private readonly endpoint = "https://web-api.tp.entsoe.eu/api";

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "ENTSO-E Transparency Platform (European Wind Forecasts)",
      provider: "ENTSO-E",
      sourceClassification: SourceClassification.REGIONAL_ENERGY,
      endpointUrl: this.endpoint,
      authType: "token",
      requestQuota: "400 requests/min per IP and securityToken",
      availableVariables: ["wind_forecast_mw", "wind_generation_mw"],
      license: "ENTSO-E Transparency Data",
      notes: "European bidding-zone wind forecast/generation (XML CIM). Requires registered securityToken.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    if (!env.ENTSOE_SECURITY_TOKEN) {
      return {
        authenticated: false,
        status: "UNCONFIGURED",
        message: "ENTSOE_SECURITY_TOKEN is not configured.",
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
    const now = new Date();
    const start = new Date(now.getTime() - 6 * 3600 * 1000);
    return this.fetchHistorical({
      ...options,
      start,
      end: now,
    });
  }

  async fetchHistorical(options: FetchOptions) {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      throw new Error(auth.message ?? "Missing ENTSOE_SECURITY_TOKEN");
    }
    const domain = options.domainEic ?? "10YGB----------A"; // Great Britain default EIC
    const start = options.start ?? new Date(Date.now() - 24 * 3600 * 1000);
    const end = options.end ?? new Date();

    const params = new URLSearchParams({
      securityToken: env.ENTSOE_SECURITY_TOKEN,
      documentType: "A69",
      processType: "A01",
      in_Domain: domain,
      psrType: "B19",
      periodStart: formatEntsoeTimestamp(start),
      periodEnd: formatEntsoeTimestamp(end),
    });

    const { response, responseTimeMs } = await fetchWithBackoff(`${this.endpoint}?${params.toString()}`, {
      timeoutMs: 15000,
      maxRetries: 2,
    });
    const raw = await response.text();
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  validate(raw: string): { ok: boolean; errors: string[] } {
    if (!raw || typeof raw !== "string") {
      return { ok: false, errors: ["Empty XML response from ENTSO-E."] };
    }
    if (raw.includes("Acknowledgement_MarketDocument")) {
      return { ok: false, errors: ["ENTSO-E returned an Acknowledgement_MarketDocument (no matching series or invalid query)."] };
    }
    if (!raw.includes("<TimeSeries>")) {
      return { ok: false, errors: ["Missing <TimeSeries> element in ENTSO-E XML response."] };
    }
    return { ok: true, errors: [] };
  }

  normalize(raw: string, options?: FetchOptions): AdapterValidationResult<NormalizedEnergyPayload> {
    const check = this.validate(raw);
    if (!check.ok) {
      return { valid: false, records: [], rejectedCount: 0, errors: check.errors, freshnessStatus: "UNKNOWN" };
    }

    const domain = options?.domainEic ?? "10YGB----------A";
    const records: NormalizedEnergyPayload[] = [];
    let rejectedCount = 0;
    let latestTs: Date | undefined;

    const periodRegex = /<Period>([\s\S]*?)<\/Period>/g;
    let match: RegExpExecArray | null;
    while ((match = periodRegex.exec(raw)) !== null) {
      const periodXml = match[1];
      const startMatch = periodXml.match(/<start>(.*?)<\/start>/);
      const resMatch = periodXml.match(/<resolution>(.*?)<\/resolution>/);
      if (!startMatch) continue;

      const baseStart = new Date(startMatch[1]);
      if (Number.isNaN(baseStart.getTime())) continue;

      const stepMinutes = resMatch?.[1] === "PT15M" ? 15 : resMatch?.[1] === "PT30M" ? 30 : 60;
      const pointRegex = /<Point>[\s\S]*?<position>(\d+)<\/position>[\s\S]*?<quantity>([\d.]+)<\/quantity>[\s\S]*?<\/Point>/g;
      let pt: RegExpExecArray | null;
      while ((pt = pointRegex.exec(periodXml)) !== null) {
        const position = Number(pt[1]);
        const quantityMw = Number(pt[2]);
        if (!Number.isFinite(position) || !Number.isFinite(quantityMw)) {
          rejectedCount++;
          continue;
        }
        const obsTs = new Date(baseStart.getTime() + (position - 1) * stepMinutes * 60 * 1000);
        if (!latestTs || obsTs > latestTs) latestTs = obsTs;

        records.push({
          sourceId: this.sourceId,
          sourceType: SourceClassification.REGIONAL_ENERGY,
          regionCode: domain,
          regionName: domain === "10YGB----------A" ? "Great Britain" : domain,
          fuelType: "WIND_ONSHORE_FORECAST",
          observationTimestamp: obsTs,
          ingestionTimestamp: new Date(),
          forecastMw: quantityMw,
          unit: "MW",
          validationStatus: "VALID",
          provenance: "ENTSO-E Transparency Platform REST API (A69/B19)",
        });
      }
    }

    return {
      valid: records.length > 0,
      records,
      rejectedCount,
      errors: [],
      latestObservationAt: latestTs,
      freshnessStatus: latestTs ? "LIVE" : "UNKNOWN",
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
    return { sourceId: this.sourceId, connectionStatus: "CONNECTED", freshnessStatus: "LIVE" };
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
