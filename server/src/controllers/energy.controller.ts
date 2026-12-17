import { NextFunction, Request, Response } from "express";
import { ElexonAdapter, ELEXON_SOURCE_METADATA } from "../adapters/elexon.adapter.js";
import { DataSourceModel, ElexonEnergyRecordModel } from "../models/index.js";
import { syncElexonGeneration } from "../services/elexon.service.js";
import { SourceClassification } from "../types/sourceTypes.js";

const adapter = new ElexonAdapter();

export async function getElexonCurrent(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const refresh = req.query.refresh === "true";
    if (refresh) {
      const syncRes = await syncElexonGeneration();
      if (syncRes.status === "UNAVAILABLE") {
        // Check if cached records exist and mark explicitly as cached
        const latestCached = await ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT" })
          .sort({ retrievedAt: -1 })
          .lean();
        if (!latestCached) {
          res.status(503).json({
            error: "ELEXON_DATA_UNAVAILABLE",
            message: "ELEXON DATA UNAVAILABLE",
            detail: syncRes.errorMessage,
          });
          return;
        }
        const cachedBatch = await ElexonEnergyRecordModel.find({
          recordKind: "CURRENT_SNAPSHOT",
          retrievedAt: latestCached.retrievedAt,
        })
          .sort({ currentUsage: -1 })
          .lean();
        res.json({
          ...ELEXON_SOURCE_METADATA,
          isCached: true,
          cacheWarning: "ELEXON DATA UNAVAILABLE — displaying last retrieved cached snapshot.",
          retrievedAt: latestCached.retrievedAt,
          records: cachedBatch,
        });
        return;
      }
    }

    // Fetch live directly when requested or return latest retrieved snapshot (or fetch live on first request)
    let latestDoc = await ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT" })
      .sort({ retrievedAt: -1 })
      .lean();

    if (!latestDoc) {
      const syncRes = await syncElexonGeneration();
      if (syncRes.status === "UNAVAILABLE") {
        res.status(503).json({
          error: "ELEXON_DATA_UNAVAILABLE",
          message: "ELEXON DATA UNAVAILABLE",
          detail: syncRes.errorMessage,
        });
        return;
      }
      latestDoc = await ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT" })
        .sort({ retrievedAt: -1 })
        .lean();
    }

    if (!latestDoc) {
      res.status(200).json({
        ...ELEXON_SOURCE_METADATA,
        message: "NO GENERATION DATA AVAILABLE",
        records: [],
      });
      return;
    }

    const records = await ElexonEnergyRecordModel.find({
      recordKind: "CURRENT_SNAPSHOT",
      retrievedAt: latestDoc.retrievedAt,
    })
      .sort({ currentUsage: -1 })
      .lean();

    const src = await DataSourceModel.findOne({ sourceId: "elexon_bmrs_gb" }).lean();
    const ageMs = Date.now() - new Date(latestDoc.retrievedAt).getTime();
    const isStale = ageMs > 15 * 60 * 1000;

    res.json({
      ...ELEXON_SOURCE_METADATA,
      isCached: isStale,
      freshnessStatus: isStale ? "STALE" : src?.freshnessStatus ?? "LIVE",
      retrievedAt: latestDoc.retrievedAt,
      latestObservationAt: src?.latestObservationAt ?? null,
      count: records.length,
      records,
    });
  } catch (err) {
    next(err);
  }
}

export async function getElexonHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const startParam = req.query.startTime ? new Date(String(req.query.startTime)) : undefined;
    const endParam = req.query.endTime ? new Date(String(req.query.endTime)) : undefined;
    const fuelType = req.query.fuelType ? String(req.query.fuelType).toUpperCase() : undefined;
    const limit = Math.min(Number(req.query.limit) || 1000, 3000);

    if (req.query.refresh === "true") {
      await syncElexonGeneration({ startTime: startParam, endTime: endParam });
    }

    const filter: Record<string, unknown> = { recordKind: "HISTORICAL_SUMMARY" };
    if (fuelType) filter.fuelType = fuelType;
    if (startParam || endParam) {
      filter.observationTimestamp = {
        ...(startParam ? { $gte: startParam } : {}),
        ...(endParam ? { $lte: endParam } : {}),
      };
    }

    let records = await ElexonEnergyRecordModel.find(filter)
      .sort({ observationTimestamp: 1 })
      .limit(limit)
      .lean();

    if (records.length === 0) {
      const syncRes = await syncElexonGeneration({ startTime: startParam, endTime: endParam });
      if (syncRes.status === "UNAVAILABLE") {
        res.status(503).json({
          error: "ELEXON_DATA_UNAVAILABLE",
          message: "ELEXON DATA UNAVAILABLE",
        });
        return;
      }
      records = await ElexonEnergyRecordModel.find(filter)
        .sort({ observationTimestamp: 1 })
        .limit(limit)
        .lean();
    }

    res.json({
      ...ELEXON_SOURCE_METADATA,
      count: records.length,
      message: records.length === 0 ? "NO GENERATION DATA AVAILABLE" : null,
      records,
    });
  } catch (err) {
    next(err);
  }
}

export async function getElexonWind(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 200, 1000);

    const [latestCurrentWind, historyWind, src] = await Promise.all([
      ElexonEnergyRecordModel.findOne({
        recordKind: "CURRENT_SNAPSHOT",
        fuelType: "WIND",
      })
        .sort({ retrievedAt: -1 })
        .lean(),
      ElexonEnergyRecordModel.find({
        recordKind: "HISTORICAL_SUMMARY",
        fuelType: "WIND",
      })
        .sort({ observationTimestamp: 1 })
        .limit(limit)
        .lean(),
      DataSourceModel.findOne({ sourceId: "elexon_bmrs_gb" }).lean(),
    ]);

    if (!latestCurrentWind && historyWind.length === 0) {
      const syncRes = await syncElexonGeneration();
      if (syncRes.status === "UNAVAILABLE") {
        res.status(503).json({
          error: "ELEXON_DATA_UNAVAILABLE",
          message: "ELEXON DATA UNAVAILABLE",
        });
        return;
      }
      const [cWind, hWind, sDoc] = await Promise.all([
        ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT", fuelType: "WIND" })
          .sort({ retrievedAt: -1 })
          .lean(),
        ElexonEnergyRecordModel.find({ recordKind: "HISTORICAL_SUMMARY", fuelType: "WIND" })
          .sort({ observationTimestamp: 1 })
          .limit(limit)
          .lean(),
        DataSourceModel.findOne({ sourceId: "elexon_bmrs_gb" }).lean(),
      ]);
      res.json({
        ...ELEXON_SOURCE_METADATA,
        sourceClassification: SourceClassification.REGIONAL_ENERGY,
        currentWind: cWind ?? null,
        latestObservationAt: sDoc?.latestObservationAt ?? null,
        historyCount: hWind.length,
        history: hWind,
        message: !cWind && hWind.length === 0 ? "NO GENERATION DATA AVAILABLE" : null,
      });
      return;
    }

    res.json({
      ...ELEXON_SOURCE_METADATA,
      sourceClassification: SourceClassification.REGIONAL_ENERGY,
      currentWind: latestCurrentWind ?? null,
      latestObservationAt: src?.latestObservationAt ?? null,
      historyCount: historyWind.length,
      history: historyWind,
      message: !latestCurrentWind && historyWind.length === 0 ? "NO GENERATION DATA AVAILABLE" : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getElexonStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const src = await DataSourceModel.findOne({ sourceId: "elexon_bmrs_gb" }).lean();
    if (!src || !src.lastSyncAt) {
      const liveProbe = await adapter.getSourceStatus();
      res.json({
        ...ELEXON_SOURCE_METADATA,
        connectionStatus: liveProbe.connectionStatus,
        lastSyncAt: null,
        latestObservationAt: liveProbe.latestObservationAt ?? null,
        freshnessStatus: liveProbe.freshnessStatus,
        lastError: liveProbe.error ?? null,
        available: liveProbe.connectionStatus !== "UNAVAILABLE",
      });
      return;
    }

    const ageMs = Date.now() - new Date(src.lastSyncAt).getTime();
    const freshness = ageMs > 15 * 60 * 1000 ? "STALE" : src.freshnessStatus;

    res.json({
      ...ELEXON_SOURCE_METADATA,
      connectionStatus: src.connectionStatus,
      lastSyncAt: src.lastSyncAt,
      latestObservationAt: src.latestObservationAt ?? null,
      freshnessStatus: freshness,
      lastError: src.lastError ?? null,
      available: src.connectionStatus !== "UNAVAILABLE",
    });
  } catch (err) {
    next(err);
  }
}

export async function getElexonFuelComparison(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    let latestDoc = await ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT" })
      .sort({ retrievedAt: -1 })
      .lean();

    if (!latestDoc) {
      const syncRes = await syncElexonGeneration();
      if (syncRes.status === "UNAVAILABLE") {
        res.status(503).json({
          error: "ELEXON_DATA_UNAVAILABLE",
          message: "ELEXON DATA UNAVAILABLE",
        });
        return;
      }
      latestDoc = await ElexonEnergyRecordModel.findOne({ recordKind: "CURRENT_SNAPSHOT" })
        .sort({ retrievedAt: -1 })
        .lean();
    }

    if (!latestDoc) {
      res.json({
        ...ELEXON_SOURCE_METADATA,
        message: "NO GENERATION DATA AVAILABLE",
        fuels: [],
      });
      return;
    }

    const fuels = await ElexonEnergyRecordModel.find({
      recordKind: "CURRENT_SNAPSHOT",
      retrievedAt: latestDoc.retrievedAt,
    })
      .sort({ currentUsage: -1 })
      .lean();

    res.json({
      ...ELEXON_SOURCE_METADATA,
      retrievedAt: latestDoc.retrievedAt,
      count: fuels.length,
      fuels,
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerElexonSync(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await syncElexonGeneration();
    if (result.status === "UNAVAILABLE") {
      res.status(503).json({
        error: "ELEXON_DATA_UNAVAILABLE",
        message: "ELEXON DATA UNAVAILABLE",
        result,
      });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
}
