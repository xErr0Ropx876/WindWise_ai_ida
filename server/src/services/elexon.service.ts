import { ElexonAdapter } from "../adapters/elexon.adapter.js";
import { env } from "../config/env.js";
import { DataSourceModel, ElexonEnergyRecordModel, SyncLogModel } from "../models/index.js";
import { emitRealTimeEvent } from "../sockets/socketGateway.js";
import { logger } from "../utils/logger.js";

const elexonAdapter = new ElexonAdapter();

let syncInFlight: Promise<ElexonSyncReport> | null = null;
let schedulerHandle: NodeJS.Timeout | null = null;

export interface ElexonSyncReport {
  status: "SUCCESS" | "SKIPPED_OVERLAP" | "UNAVAILABLE";
  retrievedAt: string;
  latestObservationAt: string | null;
  currentSnapshotInserted: number;
  historicalInserted: number;
  historicalDuplicatesSkipped: number;
  freshnessStatus: "LIVE" | "STALE" | "UNKNOWN";
  errorMessage?: string;
}

export async function syncElexonGeneration(options?: {
  startTime?: Date;
  endTime?: Date;
}): Promise<ElexonSyncReport> {
  if (syncInFlight) {
    return {
      status: "SKIPPED_OVERLAP",
      retrievedAt: new Date().toISOString(),
      latestObservationAt: null,
      currentSnapshotInserted: 0,
      historicalInserted: 0,
      historicalDuplicatesSkipped: 0,
      freshnessStatus: "UNKNOWN",
      errorMessage: "Overlapping Elexon sync skipped.",
    };
  }

  syncInFlight = (async (): Promise<ElexonSyncReport> => {
    const startedAt = new Date();
    try {
      const [currentRes, summaryRes] = await Promise.all([
        elexonAdapter.getCurrentGeneration(),
        elexonAdapter.getHistoricalGeneration({
          startTime: options?.startTime,
          endTime: options?.endTime,
        }),
      ]);

      const retrievedAt = currentRes.retrievedAt;
      const normalized = elexonAdapter.normalizeGenerationData({
        current: currentRes.data,
        summary: summaryRes.data,
        retrievedAt,
      });

      // Persist historical summary rows without duplicates
      let historicalInserted = 0;
      if (normalized.historicalRecords.length > 0) {
        const histOps = normalized.historicalRecords.map((r) => ({
          updateOne: {
            filter: {
              recordKind: "HISTORICAL_SUMMARY" as const,
              fuelType: r.fuelType,
              observationTimestamp: r.observationTimestamp,
            },
            update: { $setOnInsert: r },
            upsert: true,
          },
        }));
        const histResult = await ElexonEnergyRecordModel.bulkWrite(histOps, { ordered: false });
        historicalInserted = histResult.upsertedCount ?? 0;
      }

      // Persist current snapshot ONLY if fuel values differ (snapshotHash unique index)
      let currentSnapshotInserted = 0;
      if (normalized.currentRecords.length > 0) {
        const curOps = normalized.currentRecords.map((r) => ({
          updateOne: {
            filter: {
              recordKind: "CURRENT_SNAPSHOT" as const,
              fuelType: r.fuelType,
              snapshotHash: r.snapshotHash,
            },
            update: { $setOnInsert: r },
            upsert: true,
          },
        }));
        const curResult = await ElexonEnergyRecordModel.bulkWrite(curOps, { ordered: false });
        currentSnapshotInserted = curResult.upsertedCount ?? 0;
      }

      const latestObs = normalized.latestObservationAt;
      const freshnessStatus: "LIVE" | "STALE" | "UNKNOWN" = !latestObs
        ? "UNKNOWN"
        : Date.now() - latestObs.getTime() <= 2 * 3600 * 1000
        ? "LIVE"
        : "STALE";

      await DataSourceModel.updateOne(
        { sourceId: "elexon_bmrs_gb" },
        {
          $set: {
            connectionStatus: freshnessStatus === "LIVE" ? "CONNECTED" : "STALE",
            freshnessStatus,
            lastSyncAt: retrievedAt,
            latestIngestionAt: retrievedAt,
            ...(latestObs ? { latestObservationAt: latestObs } : {}),
            lastResponseTimeMs: currentRes.responseTimeMs,
            lastError: null,
          },
        }
      );

      await SyncLogModel.create({
        sourceId: "elexon_bmrs_gb",
        startedAt,
        finishedAt: new Date(),
        status: "SUCCESS",
        httpStatus: currentRes.httpStatus,
        responseTimeMs: currentRes.responseTimeMs,
        recordsFetched: normalized.currentRecords.length + normalized.historicalRecords.length,
        recordsInserted: currentSnapshotInserted + historicalInserted,
        duplicatesSkipped:
          normalized.historicalRecords.length - historicalInserted + (normalized.currentRecords.length - currentSnapshotInserted),
        latestObservationTimestamp: latestObs ?? undefined,
      });

      if (currentSnapshotInserted > 0 || historicalInserted > 0) {
        emitRealTimeEvent("source:status", {
          sourceId: "elexon_bmrs_gb",
          connectionStatus: freshnessStatus === "LIVE" ? "CONNECTED" : "STALE",
          freshnessStatus,
          latestObservationAt: latestObs?.toISOString() ?? null,
        });
      }

      return {
        status: "SUCCESS",
        retrievedAt: retrievedAt.toISOString(),
        latestObservationAt: latestObs?.toISOString() ?? null,
        currentSnapshotInserted,
        historicalInserted,
        historicalDuplicatesSkipped: normalized.historicalRecords.length - historicalInserted,
        freshnessStatus,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "ELEXON DATA UNAVAILABLE";
      logger.error({ err: msg }, "Elexon BMRS synchronization failed");

      await SyncLogModel.create({
        sourceId: "elexon_bmrs_gb",
        startedAt,
        finishedAt: new Date(),
        status: "UNAVAILABLE",
        recordsFetched: 0,
        recordsInserted: 0,
        duplicatesSkipped: 0,
        errorMessage: msg,
      });

      await DataSourceModel.updateOne(
        { sourceId: "elexon_bmrs_gb" },
        {
          $set: {
            connectionStatus: "UNAVAILABLE",
            lastError: msg,
          },
        }
      );

      emitRealTimeEvent("source:status", {
        sourceId: "elexon_bmrs_gb",
        connectionStatus: "UNAVAILABLE",
        error: msg,
      });

      return {
        status: "UNAVAILABLE",
        retrievedAt: new Date().toISOString(),
        latestObservationAt: null,
        currentSnapshotInserted: 0,
        historicalInserted: 0,
        historicalDuplicatesSkipped: 0,
        freshnessStatus: "UNKNOWN",
        errorMessage: msg,
      };
    } finally {
      syncInFlight = null;
    }
  })();

  return syncInFlight;
}

export function startElexonScheduler(): void {
  if (schedulerHandle || env.NODE_ENV === "test") return;
  const intervalMs = Math.max(env.ELEXON_SYNC_INTERVAL_MINUTES, 1) * 60 * 1000;
  schedulerHandle = setInterval(() => {
    void syncElexonGeneration();
  }, intervalMs);
  schedulerHandle.unref();
  logger.info(
    { intervalMinutes: env.ELEXON_SYNC_INTERVAL_MINUTES },
    "Started Elexon BMRS periodic synchronization scheduler"
  );
}

export function stopElexonScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
}
