import {
  AdapterHttpError,
  createAdapterRegistry,
  DataSourceAdapter,
  FetchOptions,
  NormalizedEnergyPayload,
  NormalizedSensorPayload,
  NormalizedWeatherPayload,
  SyncExecutionResult,
} from "../adapters/index.js";
import {
  DataSourceModel,
  EnergyRecordModel,
  SensorReadingModel,
  SyncLogModel,
  TurbineModel,
  WeatherReadingModel,
  WindFarmModel,
} from "../models/index.js";
import { emitRealTimeEvent } from "../sockets/socketGateway.js";
import { SourceClassification } from "../types/sourceTypes.js";
import { logger } from "../utils/logger.js";
import { syncElexonGeneration } from "./elexon.service.js";

export class DataSourceManager {
  private readonly adapters: Map<string, DataSourceAdapter>;

  constructor(adapters: Map<string, DataSourceAdapter> = createAdapterRegistry()) {
    this.adapters = adapters;
  }

  getAdapter(sourceId: string): DataSourceAdapter | undefined {
    return this.adapters.get(sourceId);
  }

  listAdapters(): DataSourceAdapter[] {
    return Array.from(this.adapters.values());
  }

  /**
   * Registers source metadata definitions ONLY (no operational readings inserted).
   */
  async ensureSourceRegistryInitialized(): Promise<void> {
    for (const adapter of this.adapters.values()) {
      const meta = adapter.getSourceMetadata();
      const auth = await adapter.authenticate();
      const existing = await DataSourceModel.findOne({ sourceId: meta.sourceId }).lean();
      if (!existing) {
        await DataSourceModel.create({
          sourceId: meta.sourceId,
          name: meta.name,
          provider: meta.provider,
          sourceClassification: meta.sourceClassification,
          endpointUrl: meta.endpointUrl,
          authType: meta.authType,
          requestQuota: meta.requestQuota,
          availableVariables: meta.availableVariables,
          license: meta.license,
          notes: meta.notes,
          connectionStatus: auth.authenticated ? "UNCONFIGURED" : "UNCONFIGURED",
          freshnessStatus: "UNKNOWN",
          lastError: auth.authenticated ? undefined : auth.message,
        });
      } else if (!auth.authenticated && existing.connectionStatus !== "UNCONFIGURED") {
        await DataSourceModel.updateOne(
          { sourceId: meta.sourceId },
          { $set: { connectionStatus: "UNCONFIGURED", lastError: auth.message } }
        );
      }
    }
  }

  async syncSource(
    sourceId: string,
    options: FetchOptions & { mode?: "latest" | "historical" } = {}
  ): Promise<SyncExecutionResult> {
    await this.ensureSourceRegistryInitialized();
    const adapter = this.adapters.get(sourceId);
    if (!adapter) {
      throw new Error(`Unknown data source '${sourceId}'`);
    }

    if (sourceId === "elexon_bmrs_gb") {
      const elexonRes = await syncElexonGeneration({
        startTime: options.start,
        endTime: options.end,
      });
      return {
        sourceId,
        status: elexonRes.status === "UNAVAILABLE" ? "UNAVAILABLE" : "SUCCESS",
        connectionStatus:
          elexonRes.status === "UNAVAILABLE"
            ? "UNAVAILABLE"
            : elexonRes.freshnessStatus === "LIVE"
            ? "CONNECTED"
            : "STALE",
        freshnessStatus: elexonRes.freshnessStatus,
        recordsFetched: elexonRes.currentSnapshotInserted + elexonRes.historicalInserted,
        recordsInserted: elexonRes.currentSnapshotInserted + elexonRes.historicalInserted,
        duplicatesSkipped: elexonRes.historicalDuplicatesSkipped,
        latestObservationTimestamp: elexonRes.latestObservationAt
          ? new Date(elexonRes.latestObservationAt)
          : undefined,
        errorMessage: elexonRes.errorMessage,
      };
    }

    const startedAt = new Date();
    const meta = adapter.getSourceMetadata();
    const auth = await adapter.authenticate();

    if (!auth.authenticated) {
      const msg = auth.message ?? "Credentials not configured.";
      await SyncLogModel.create({
        sourceId,
        startedAt,
        finishedAt: new Date(),
        status: "UNAVAILABLE",
        recordsFetched: 0,
        recordsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: msg,
      });
      await DataSourceModel.updateOne(
        { sourceId },
        {
          $set: {
            connectionStatus: "UNCONFIGURED",
            freshnessStatus: "UNKNOWN",
            lastError: msg,
          },
        }
      );
      emitRealTimeEvent("source:status", { sourceId, connectionStatus: "UNCONFIGURED", error: msg });
      return {
        sourceId,
        status: "UNAVAILABLE",
        connectionStatus: "UNCONFIGURED",
        freshnessStatus: "UNKNOWN",
        recordsFetched: 0,
        recordsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: msg,
      };
    }

    const existingDoc = await DataSourceModel.findOne({ sourceId }).lean();
    const incrementalSince =
      options.since ??
      (sourceId === "thingspeak_wind_3596991" && existingDoc?.latestObservationAt
        ? new Date(existingDoc.latestObservationAt)
        : undefined);

    try {
      const fetched =
        options.mode === "historical"
          ? await adapter.fetchHistorical(options)
          : await adapter.fetchLatest({ ...options, since: incrementalSince });

      const norm = adapter.normalize(fetched.raw, options);
      if (!norm.valid && norm.records.length === 0) {
        const errMsg = norm.errors.join("; ") || "Validation rejected all returned records.";
        await SyncLogModel.create({
          sourceId,
          startedAt,
          finishedAt: new Date(),
          status: "ERROR",
          httpStatus: fetched.httpStatus,
          responseTimeMs: fetched.responseTimeMs,
          recordsFetched: 0,
          recordsInserted: 0,
          duplicatesSkipped: 0,
          errorMessage: errMsg,
        });
        await DataSourceModel.updateOne(
          { sourceId },
          {
            $set: {
              connectionStatus: "ERROR",
              lastResponseTimeMs: fetched.responseTimeMs,
              lastError: errMsg,
            },
          }
        );
        emitRealTimeEvent("source:status", { sourceId, connectionStatus: "ERROR", error: errMsg });
        return {
          sourceId,
          status: "ERROR",
          connectionStatus: "ERROR",
          freshnessStatus: "UNKNOWN",
          httpStatus: fetched.httpStatus,
          responseTimeMs: fetched.responseTimeMs,
          recordsFetched: 0,
          recordsInserted: 0,
          duplicatesSkipped: 0,
          errorMessage: errMsg,
        };
      }

      const { insertedCount, duplicatesSkipped } = await this.persistNormalizedRecords(
        meta.sourceClassification,
        norm.records
      );

      // Register simulated ThingSpeak farm/turbine metadata ONLY after real records are fetched
      if (sourceId === "thingspeak_wind_3596991" && norm.records.length > 0) {
        const first = norm.records[0] as NormalizedSensorPayload;
        await WindFarmModel.updateOne(
          { farmId: first.farmId },
          {
            $setOnInsert: {
              farmId: first.farmId,
              name: "ThingSpeak Public Channel 3596991 (Simulated)",
              country: "Public Telemetry",
              latitude: 0,
              longitude: 0,
              ratedCapacityKw: 2000,
              turbineCount: 1,
              sourceId,
              sourceClassification: SourceClassification.SIMULATED_TELEMETRY,
              provenance: meta.notes,
              license: meta.license,
            },
          },
          { upsert: true }
        );
        await TurbineModel.updateOne(
          { turbineId: first.turbineId },
          {
            $setOnInsert: {
              turbineId: first.turbineId,
              farmId: first.farmId,
              name: "Simulated 2 MW Telemetry Unit",
              ratedPowerKw: 2000,
              samplingIntervalMinutes: 1,
              sourceId,
              sourceClassification: SourceClassification.SIMULATED_TELEMETRY,
              availableVariables: meta.availableVariables,
              provenance: first.provenance,
            },
          },
          { upsert: true }
        );
      }

      const persistedFreshness: "LIVE" | "HISTORICAL" | "STALE" | "UNKNOWN" =
        norm.freshnessStatus === "FORECAST" ? "LIVE" : norm.freshnessStatus;

      const connStatus: "CONNECTED" | "STALE" =
        persistedFreshness === "STALE" ? "STALE" : "CONNECTED";

      const staleNote =
        connStatus === "STALE" && norm.latestObservationAt
          ? `Latest observation timestamp (${norm.latestObservationAt.toISOString()}) is older than 15 minutes.`
          : undefined;

      const now = new Date();
      await DataSourceModel.updateOne(
        { sourceId },
        {
          $set: {
            connectionStatus: connStatus,
            freshnessStatus: persistedFreshness,
            lastSyncAt: now,
            latestIngestionAt: now,
            ...(norm.latestObservationAt ? { latestObservationAt: norm.latestObservationAt } : {}),
            lastResponseTimeMs: fetched.responseTimeMs,
            lastError: staleNote ?? null,
          },
        }
      );

      await SyncLogModel.create({
        sourceId,
        startedAt,
        finishedAt: now,
        status: norm.rejectedCount > 0 ? "PARTIAL" : "SUCCESS",
        httpStatus: fetched.httpStatus,
        responseTimeMs: fetched.responseTimeMs,
        recordsFetched: norm.records.length + norm.rejectedCount,
        recordsInserted: insertedCount,
        duplicatesSkipped,
        latestObservationTimestamp: norm.latestObservationAt,
        errorMessage: staleNote,
      });

      emitRealTimeEvent("source:status", {
        sourceId,
        connectionStatus: connStatus,
        freshnessStatus: persistedFreshness,
        latestObservationAt: norm.latestObservationAt,
      });

      if (insertedCount > 0 && meta.sourceClassification === SourceClassification.SIMULATED_TELEMETRY) {
        const latestRec = norm.records[norm.records.length - 1] as NormalizedSensorPayload;
        emitRealTimeEvent("sensor:new", {
          sourceId,
          sourceType: latestRec.sourceType,
          turbineId: latestRec.turbineId,
          observationTimestamp: latestRec.observationTimestamp,
          insertedCount,
        });
      }

      return {
        sourceId,
        status: norm.rejectedCount > 0 ? "PARTIAL" : "SUCCESS",
        connectionStatus: connStatus,
        freshnessStatus: persistedFreshness,
        httpStatus: fetched.httpStatus,
        responseTimeMs: fetched.responseTimeMs,
        recordsFetched: norm.records.length + norm.rejectedCount,
        recordsInserted: insertedCount,
        duplicatesSkipped,
        latestObservationTimestamp: norm.latestObservationAt,
        errorMessage: staleNote,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      const httpStatus = err instanceof AdapterHttpError ? err.httpStatus : undefined;
      logger.error({ sourceId, err: msg }, "Data source sync failed");

      await SyncLogModel.create({
        sourceId,
        startedAt,
        finishedAt: new Date(),
        status: "UNAVAILABLE",
        httpStatus,
        recordsFetched: 0,
        recordsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: msg,
      });

      await DataSourceModel.updateOne(
        { sourceId },
        {
          $set: {
            connectionStatus: "UNAVAILABLE",
            lastError: msg,
          },
        }
      );

      emitRealTimeEvent("source:status", {
        sourceId,
        connectionStatus: "UNAVAILABLE",
        error: msg,
      });

      return {
        sourceId,
        status: "UNAVAILABLE",
        connectionStatus: "UNAVAILABLE",
        freshnessStatus: "UNKNOWN",
        httpStatus,
        recordsFetched: 0,
        recordsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: msg,
      };
    }
  }

  private async persistNormalizedRecords(
    classification: SourceClassification,
    records: unknown[]
  ): Promise<{ insertedCount: number; duplicatesSkipped: number }> {
    if (records.length === 0) return { insertedCount: 0, duplicatesSkipped: 0 };

    if (
      classification === SourceClassification.SIMULATED_TELEMETRY ||
      classification === SourceClassification.LIVE_OBSERVED
    ) {
      const typed = records as NormalizedSensorPayload[];
      const ops = typed.map((r) => ({
        updateOne: {
          filter: {
            sourceId: r.sourceId,
            turbineId: r.turbineId,
            observationTimestamp: r.observationTimestamp,
          },
          update: { $setOnInsert: r },
          upsert: true,
        },
      }));
      const res = await SensorReadingModel.bulkWrite(ops, { ordered: false });
      const insertedCount = res.upsertedCount ?? 0;
      return { insertedCount, duplicatesSkipped: typed.length - insertedCount };
    }

    if (
      classification === SourceClassification.MODELLED_WEATHER ||
      classification === SourceClassification.WEATHER_FORECAST
    ) {
      const typed = records as NormalizedWeatherPayload[];
      const ops = typed.map((r) => ({
        updateOne: {
          filter: {
            sourceId: r.sourceId,
            locationId: r.locationId,
            sourceType: r.sourceType,
            observationTimestamp: r.observationTimestamp,
          },
          update: { $setOnInsert: r },
          upsert: true,
        },
      }));
      const res = await WeatherReadingModel.bulkWrite(ops, { ordered: false });
      const insertedCount = res.upsertedCount ?? 0;
      return { insertedCount, duplicatesSkipped: typed.length - insertedCount };
    }

    const typed = records as NormalizedEnergyPayload[];
    const ops = typed.map((r) => ({
      updateOne: {
        filter: {
          sourceId: r.sourceId,
          regionCode: r.regionCode,
          fuelType: r.fuelType,
          observationTimestamp: r.observationTimestamp,
        },
        update: { $setOnInsert: r },
        upsert: true,
      },
    }));
    const res = await EnergyRecordModel.bulkWrite(ops, { ordered: false });
    const insertedCount = res.upsertedCount ?? 0;
    return { insertedCount, duplicatesSkipped: typed.length - insertedCount };
  }
}

export const dataSourceManager = new DataSourceManager();
