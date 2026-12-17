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

export interface NormalizedEnergyPayload {
  sourceId: string;
  sourceType: SourceClassification.REGIONAL_ENERGY;
  regionCode: string;
  regionName: string;
  fuelType: string;
  observationTimestamp: Date;
  ingestionTimestamp: Date;
  originalRecordId?: string;
  generationMw?: number;
  forecastMw?: number;
  demandMw?: number;
  unit: string;
  validationStatus: "VALID" | "FLAGGED";
  provenance: string;
}

export class IndiaEnergyAtlasAdapter
  implements DataSourceAdapter<Record<string, unknown>, NormalizedEnergyPayload>
{
  private readonly sourceId = "india_energy_atlas";
  private readonly baseUrl = "https://api.energymap.in/developer/v1";

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "India Energy Atlas (Regional Grid & Fuel Mix)",
      provider: "India Energy Atlas (energymap.in)",
      sourceClassification: SourceClassification.REGIONAL_ENERGY,
      endpointUrl: `${this.baseUrl}/grid/demand/latest`,
      authType: "api_key",
      requestQuota: "Tier-dependent (Free tier: CC BY 4.0, 7-day history cap; State-level wind requires Institutional/Growth+)",
      availableVariables: ["demand_mw", "wind_generation_mw", "fuel_mix_mw"],
      license: "CC BY 4.0 (Free tier)",
      notes: "Regional grid aggregate data; never treated as turbine-level SCADA output.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    if (!env.INDIA_ENERGY_ATLAS_API_KEY) {
      return {
        authenticated: false,
        status: "UNCONFIGURED",
        message: "INDIA_ENERGY_ATLAS_API_KEY is not configured.",
      };
    }
    return { authenticated: true, status: "CONNECTED" };
  }

  private getHeaders(): Record<string, string> {
    return { "X-API-Key": env.INDIA_ENERGY_ATLAS_API_KEY };
  }

  async connect() {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      return { ok: false, responseTimeMs: 0, error: auth.message };
    }
    try {
      const { response, responseTimeMs } = await fetchWithBackoff(`${this.baseUrl}/ping`, {
        headers: this.getHeaders(),
        timeoutMs: 10000,
        maxRetries: 1,
      });
      return { ok: response.ok, httpStatus: response.status, responseTimeMs };
    } catch (err) {
      return {
        ok: false,
        responseTimeMs: 0,
        error: err instanceof Error ? err.message : "Connection failed",
      };
    }
  }

  async fetchLatest(_options?: FetchOptions) {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      throw new Error(auth.message ?? "Missing INDIA_ENERGY_ATLAS_API_KEY");
    }
    const { response, responseTimeMs } = await fetchWithBackoff(
      `${this.baseUrl}/grid/demand/latest`,
      { headers: this.getHeaders(), timeoutMs: 12000, maxRetries: 2 }
    );
    const raw = (await response.json()) as Record<string, unknown>;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  async fetchHistorical(options: FetchOptions) {
    const auth = await this.authenticate();
    if (!auth.authenticated) {
      throw new Error(auth.message ?? "Missing INDIA_ENERGY_ATLAS_API_KEY");
    }
    const params = new URLSearchParams();
    if (options.start) params.set("start", options.start.toISOString());
    if (options.end) params.set("end", options.end.toISOString());
    const { response, responseTimeMs } = await fetchWithBackoff(
      `${this.baseUrl}/grid/demand?${params.toString()}`,
      { headers: this.getHeaders(), timeoutMs: 12000, maxRetries: 2 }
    );
    const raw = (await response.json()) as Record<string, unknown>;
    return { raw, httpStatus: response.status, responseTimeMs };
  }

  private extractRawItems(raw: Record<string, unknown>): Array<Record<string, unknown>> {
    if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
    const dataField = raw.data;
    if (Array.isArray(dataField)) return dataField as Array<Record<string, unknown>>;
    if (dataField && typeof dataField === "object") {
      const dataObj = dataField as Record<string, unknown>;
      if (Array.isArray(dataObj.items)) return dataObj.items as Array<Record<string, unknown>>;
      if (dataObj.all_india && typeof dataObj.all_india === "object") {
        return [{ state: "All India", ...(dataObj.all_india as Record<string, unknown>) }];
      }
    }
    return [raw];
  }

  validate(raw: Record<string, unknown>): { ok: boolean; errors: string[] } {
    if (!raw || typeof raw !== "object") {
      return { ok: false, errors: ["Invalid JSON response from India Energy Atlas."] };
    }
    const items = this.extractRawItems(raw);
    if (items.length === 0) {
      return { ok: false, errors: ["Empty data payload returned by India Energy Atlas."] };
    }
    return { ok: true, errors: [] };
  }

  normalize(raw: Record<string, unknown>): AdapterValidationResult<NormalizedEnergyPayload> {
    const check = this.validate(raw);
    if (!check.ok) {
      return {
        valid: false,
        records: [],
        rejectedCount: 0,
        errors: check.errors,
        freshnessStatus: "UNKNOWN",
      };
    }

    const rawItems = this.extractRawItems(raw);
    const records: NormalizedEnergyPayload[] = [];
    let rejectedCount = 0;
    let latestTs: Date | undefined;

    for (const item of rawItems) {
      const tsStr = String(item.timestamp ?? item.datetime ?? item.time ?? "").trim();
      if (!tsStr) {
        rejectedCount++;
        continue;
      }
      const ts = new Date(tsStr);
      if (Number.isNaN(ts.getTime())) {
        rejectedCount++;
        continue;
      }

      const demandRaw = item.demand_mw ?? item.demand;
      const demandMw =
        demandRaw !== null && demandRaw !== undefined && demandRaw !== ""
          ? Number(demandRaw)
          : undefined;

      const genRaw = item.wind_mw ?? item.generation_mw;
      const windMw =
        genRaw !== null && genRaw !== undefined && genRaw !== "" ? Number(genRaw) : undefined;

      if (
        (demandMw === undefined || !Number.isFinite(demandMw)) &&
        (windMw === undefined || !Number.isFinite(windMw))
      ) {
        rejectedCount++;
        continue;
      }

      if (!latestTs || ts > latestTs) latestTs = ts;

      const regionLabel = String(
        item.state_name ?? item.region_name ?? item.state ?? "All India"
      ).trim();
      const regionCode = String(
        item.state_code ??
          item.region ??
          regionLabel
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, "_")
            .replace(/^_|_$/g, "")
            .slice(0, 24)
      );

      records.push({
        sourceId: this.sourceId,
        sourceType: SourceClassification.REGIONAL_ENERGY,
        regionCode: regionCode || "IN",
        regionName: regionLabel || "All India",
        fuelType: String(item.fuel_type ?? (windMw !== undefined ? "WIND" : "TOTAL_DEMAND")),
        observationTimestamp: ts,
        ingestionTimestamp: new Date(),
        generationMw: windMw !== undefined && Number.isFinite(windMw) ? windMw : undefined,
        demandMw: demandMw !== undefined && Number.isFinite(demandMw) ? demandMw : undefined,
        unit: "MW",
        validationStatus: "VALID",
        provenance: item.source
          ? `India Energy Atlas v1 (${String(item.source)}, ${String(item.source_type ?? "grid")})`
          : "India Energy Atlas Developer API v1",
      });
    }

    return {
      valid: records.length > 0,
      records,
      rejectedCount,
      errors: records.length > 0 ? [] : ["Validation rejected all returned records."],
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
    const conn = await this.connect();
    return {
      sourceId: this.sourceId,
      connectionStatus: conn.ok ? "CONNECTED" : "UNAVAILABLE",
      freshnessStatus: conn.ok ? "LIVE" : "UNKNOWN",
      responseTimeMs: conn.responseTimeMs,
      error: conn.error,
    };
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
