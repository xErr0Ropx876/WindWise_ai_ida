import crypto from "crypto";
import { env } from "../config/env.js";
import { DataSourceModel } from "../models/index.js";
import { SourceClassification } from "../types/sourceTypes.js";
import {
  ElexonCurrentItem,
  elexonCurrentResponseSchema,
  ElexonSummaryPeriod,
  elexonSummaryResponseSchema,
} from "../validators/elexon.validator.js";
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

export const ELEXON_SOURCE_METADATA = {
  provider: "Elexon BMRS",
  region: "Great Britain",
  sourceType: SourceClassification.REGIONAL_ENERGY,
  dataCategory: "ELECTRICITY_GENERATION",
} as const;

export interface ElexonRawBundle {
  current?: ElexonCurrentItem[];
  summary?: ElexonSummaryPeriod[];
}

export interface NormalizedElexonRecord {
  provider: string;
  region: string;
  sourceType: SourceClassification.REGIONAL_ENERGY;
  dataCategory: string;
  recordKind: "CURRENT_SNAPSHOT" | "HISTORICAL_SUMMARY";
  dataset: string;
  fuelType: string;
  currentUsage?: number;
  currentPercentage?: number;
  halfHourUsage?: number;
  halfHourPercentage?: number;
  twentyFourHourUsage?: number;
  twentyFourHourPercentage?: number;
  generationMw?: number;
  settlementPeriod?: number;
  unit: string;
  observationTimestamp: Date | null;
  retrievedAt: Date;
  snapshotHash?: string;
  sourceMetadata: Record<string, unknown>;
  rawRecord: Record<string, unknown>;
}

export class ElexonAdapter
  implements DataSourceAdapter<ElexonRawBundle | ElexonSummaryPeriod[], NormalizedEnergyPayload>
{
  private readonly sourceId = "elexon_bmrs_gb";
  private readonly baseUrl: string;

  constructor(baseUrl: string = env.ELEXON_BASE_URL) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  getSourceMetadata(): SourceMetadata {
    return {
      sourceId: this.sourceId,
      name: "Elexon BMRS (Great Britain Electricity Generation)",
      provider: "Elexon BMRS",
      sourceClassification: SourceClassification.REGIONAL_ENERGY,
      endpointUrl: `${this.baseUrl}/generation/outturn/current?format=json`,
      authType: "none",
      requestQuota: "Public Elexon Insights BMRS API (no token required; 5-min respectful polling)",
      availableVariables: [
        "currentUsage_mw",
        "currentPercentage",
        "halfHourUsage_mw",
        "twentyFourHourUsage_mwh",
        "summary_generation_mw",
      ],
      license: "Elexon BMRS Open Data",
      notes:
        "Great Britain grid-level generation by fuel type (FUELINSTHHCUR / FUELINST). Regional grid aggregate, never turbine SCADA.",
    };
  }

  async authenticate(): Promise<AuthCheckResult> {
    return {
      authenticated: true,
      status: "CONNECTED",
      message: "Public Elexon BMRS endpoints require no API key.",
    };
  }

  async getCurrentGeneration(): Promise<{
    data: ElexonCurrentItem[];
    httpStatus: number;
    responseTimeMs: number;
    retrievedAt: Date;
  }> {
    const url = `${this.baseUrl}/generation/outturn/current?format=json`;
    const { response, responseTimeMs } = await fetchWithBackoff(url, {
      timeoutMs: 12000,
      maxRetries: 2,
    });
    const raw = await response.json();
    const parsed = elexonCurrentResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Invalid Elexon current payload: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      httpStatus: response.status,
      responseTimeMs,
      retrievedAt: new Date(),
    };
  }

  async getHistoricalGeneration(options?: {
    startTime?: Date;
    endTime?: Date;
  }): Promise<{
    data: ElexonSummaryPeriod[];
    httpStatus: number;
    responseTimeMs: number;
    retrievedAt: Date;
  }> {
    const params = new URLSearchParams({ format: "json" });
    if (options?.startTime) params.set("startTime", options.startTime.toISOString());
    if (options?.endTime) params.set("endTime", options.endTime.toISOString());

    const url = `${this.baseUrl}/generation/outturn/summary?${params.toString()}`;
    const { response, responseTimeMs } = await fetchWithBackoff(url, {
      timeoutMs: 15000,
      maxRetries: 2,
    });
    const raw = await response.json();
    const parsed = elexonSummaryResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Invalid Elexon summary payload: ${parsed.error.message}`);
    }
    return {
      data: parsed.data,
      httpStatus: response.status,
      responseTimeMs,
      retrievedAt: new Date(),
    };
  }

  validateResponse(
    raw: unknown,
    kind: "current" | "summary"
  ): { ok: boolean; errors: string[] } {
    const schema =
      kind === "current" ? elexonCurrentResponseSchema : elexonSummaryResponseSchema;
    const res = schema.safeParse(raw);
    if (!res.success) {
      return {
        ok: false,
        errors: res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
      };
    }
    return { ok: true, errors: [] };
  }

  normalizeGenerationData(params: {
    current?: ElexonCurrentItem[];
    summary?: ElexonSummaryPeriod[];
    retrievedAt: Date;
  }): {
    currentRecords: NormalizedElexonRecord[];
    historicalRecords: NormalizedElexonRecord[];
    latestObservationAt: Date | null;
  } {
    const currentRecords: NormalizedElexonRecord[] = [];
    const historicalRecords: NormalizedElexonRecord[] = [];
    let latestObservationAt: Date | null = null;

    if (params.summary) {
      for (const period of params.summary) {
        const obsTs = new Date(period.startTime);
        if (Number.isNaN(obsTs.getTime())) continue;
        if (!latestObservationAt || obsTs > latestObservationAt) {
          latestObservationAt = obsTs;
        }
        for (const item of period.data) {
          historicalRecords.push({
            provider: ELEXON_SOURCE_METADATA.provider,
            region: ELEXON_SOURCE_METADATA.region,
            sourceType: SourceClassification.REGIONAL_ENERGY,
            dataCategory: ELEXON_SOURCE_METADATA.dataCategory,
            recordKind: "HISTORICAL_SUMMARY",
            dataset: "FUELINST_SUMMARY",
            fuelType: item.fuelType,
            generationMw: item.generation,
            settlementPeriod: period.settlementPeriod,
            unit: "MW",
            observationTimestamp: obsTs,
            retrievedAt: params.retrievedAt,
            sourceMetadata: { ...ELEXON_SOURCE_METADATA, settlementPeriod: period.settlementPeriod },
            rawRecord: { startTime: period.startTime, settlementPeriod: period.settlementPeriod, ...item },
          });
        }
      }
    }

    if (params.current) {
      // Hash the numerical values across all fuel categories so identical repeated snapshots are skipped
      const snapshotDigest = crypto
        .createHash("sha256")
        .update(
          JSON.stringify(
            params.current.map((c) => ({
              f: c.fuelType,
              cu: c.currentUsage,
              hu: c.halfHourUsage,
              tu: c.twentyFourHourUsage,
            }))
          )
        )
        .digest("hex")
        .slice(0, 24);

      for (const item of params.current) {
        currentRecords.push({
          provider: ELEXON_SOURCE_METADATA.provider,
          region: ELEXON_SOURCE_METADATA.region,
          sourceType: SourceClassification.REGIONAL_ENERGY,
          dataCategory: ELEXON_SOURCE_METADATA.dataCategory,
          recordKind: "CURRENT_SNAPSHOT",
          dataset: item.dataset,
          fuelType: item.fuelType,
          currentUsage: item.currentUsage,
          currentPercentage: item.currentPercentage,
          halfHourUsage: item.halfHourUsage,
          halfHourPercentage: item.halfHourPercentage,
          twentyFourHourUsage: item.twentyFourHourUsage,
          twentyFourHourPercentage: item.twentyFourHourPercentage,
          generationMw: item.currentUsage,
          unit: "MW",
          // Note: Elexon /current does not supply an observation timestamp field; keep null unless explicitly provided
          observationTimestamp: null,
          retrievedAt: params.retrievedAt,
          snapshotHash: snapshotDigest,
          sourceMetadata: { ...ELEXON_SOURCE_METADATA },
          rawRecord: { ...item },
        });
      }
    }

    return { currentRecords, historicalRecords, latestObservationAt };
  }

  async getSourceStatus(): Promise<AdapterStatusReport> {
    try {
      const [cur, sum] = await Promise.all([
        this.getCurrentGeneration(),
        this.getHistoricalGeneration(),
      ]);
      const norm = this.normalizeGenerationData({
        current: cur.data,
        summary: sum.data,
        retrievedAt: cur.retrievedAt,
      });
      const freshness =
        norm.latestObservationAt && Date.now() - norm.latestObservationAt.getTime() <= 2 * 3600 * 1000
          ? "LIVE"
          : "STALE";
      return {
        sourceId: this.sourceId,
        connectionStatus: freshness === "LIVE" ? "CONNECTED" : "STALE",
        freshnessStatus: freshness,
        latestObservationAt: norm.latestObservationAt ?? undefined,
        responseTimeMs: cur.responseTimeMs,
      };
    } catch (err) {
      return {
        sourceId: this.sourceId,
        connectionStatus: "UNAVAILABLE",
        freshnessStatus: "UNKNOWN",
        error: err instanceof Error ? err.message : "ELEXON DATA UNAVAILABLE",
      };
    }
  }

  // --- DataSourceAdapter interface methods for unified DataSourceManager compatibility ---
  async connect() {
    try {
      const cur = await this.getCurrentGeneration();
      return { ok: cur.data.length > 0, httpStatus: cur.httpStatus, responseTimeMs: cur.responseTimeMs };
    } catch (err) {
      return { ok: false, responseTimeMs: 0, error: err instanceof Error ? err.message : "Unavailable" };
    }
  }

  async fetchLatest() {
    const [cur, sum] = await Promise.all([
      this.getCurrentGeneration(),
      this.getHistoricalGeneration(),
    ]);
    return {
      raw: { current: cur.data, summary: sum.data } as ElexonRawBundle,
      httpStatus: cur.httpStatus,
      responseTimeMs: cur.responseTimeMs,
    };
  }

  async fetchHistorical(options: FetchOptions) {
    const sum = await this.getHistoricalGeneration({
      startTime: options.start,
      endTime: options.end,
    });
    return {
      raw: { summary: sum.data } as ElexonRawBundle,
      httpStatus: sum.httpStatus,
      responseTimeMs: sum.responseTimeMs,
    };
  }

  validate(raw: ElexonRawBundle | ElexonSummaryPeriod[]) {
    if (Array.isArray(raw)) return this.validateResponse(raw, "summary");
    if (raw.current) return this.validateResponse(raw.current, "current");
    if (raw.summary) return this.validateResponse(raw.summary, "summary");
    return { ok: false, errors: ["Empty Elexon bundle."] };
  }

  normalize(raw: ElexonRawBundle | ElexonSummaryPeriod[]): AdapterValidationResult<NormalizedEnergyPayload> {
    const bundle: ElexonRawBundle = Array.isArray(raw) ? { summary: raw } : raw;
    const norm = this.normalizeGenerationData({
      current: bundle.current,
      summary: bundle.summary,
      retrievedAt: new Date(),
    });
    const energyRows: NormalizedEnergyPayload[] = norm.historicalRecords.map((h) => ({
      sourceId: this.sourceId,
      sourceType: SourceClassification.REGIONAL_ENERGY,
      regionCode: "GB",
      regionName: "Great Britain",
      fuelType: h.fuelType,
      observationTimestamp: h.observationTimestamp!,
      ingestionTimestamp: h.retrievedAt,
      generationMw: h.generationMw,
      unit: "MW",
      validationStatus: "VALID",
      provenance: "Elexon BMRS Insights API (FUELINST_SUMMARY)",
    }));
    const latest = norm.latestObservationAt ?? undefined;
    const isFresh = latest && Date.now() - latest.getTime() <= 2 * 3600 * 1000;
    return {
      valid: energyRows.length > 0 || norm.currentRecords.length > 0,
      records: energyRows,
      rejectedCount: 0,
      errors: [],
      latestObservationAt: latest,
      freshnessStatus: isFresh ? "LIVE" : latest ? "STALE" : "UNKNOWN",
    };
  }

  async getStatus() {
    return this.getSourceStatus();
  }

  async getLastSync(): Promise<Date | null> {
    const doc = await DataSourceModel.findOne({ sourceId: this.sourceId }).select("lastSyncAt").lean();
    return doc?.lastSyncAt ?? null;
  }
}
