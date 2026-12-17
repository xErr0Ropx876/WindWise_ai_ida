import { NextFunction, Request, Response } from "express";
import { DataSourceModel, SyncLogModel } from "../models/index.js";
import { dataSourceManager } from "../services/dataSourceManager.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export async function listSources(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await dataSourceManager.ensureSourceRegistryInitialized();
    const sources = await DataSourceModel.find().sort({ sourceId: 1 }).lean();
    res.json({
      count: sources.length,
      statusMessage: sources.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      sources,
    });
  } catch (err) {
    next(err);
  }
}

export async function getSourcesStatus(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await dataSourceManager.ensureSourceRegistryInitialized();
    const sources = await DataSourceModel.find()
      .select(
        "sourceId name provider sourceClassification connectionStatus lastSyncAt latestObservationAt latestIngestionAt lastResponseTimeMs freshnessStatus lastError"
      )
      .sort({ sourceId: 1 })
      .lean();
    res.json({
      count: sources.length,
      statusMessage: sources.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      sources,
    });
  } catch (err) {
    next(err);
  }
}

export async function syncSource(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sourceId = String(req.params.id);
    if (!dataSourceManager.getAdapter(sourceId)) {
      res.status(404).json({ error: "NOT_FOUND", message: `Unknown source '${sourceId}'.` });
      return;
    }

    const mode = req.body?.mode === "historical" ? "historical" : "latest";
    const result = await dataSourceManager.syncSource(sourceId, {
      mode,
      latitude: req.body?.latitude !== undefined ? Number(req.body.latitude) : undefined,
      longitude: req.body?.longitude !== undefined ? Number(req.body.longitude) : undefined,
      locationId: req.body?.locationId ? String(req.body.locationId) : undefined,
      limit: req.body?.limit !== undefined ? Number(req.body.limit) : undefined,
    });

    if (result.status === "UNAVAILABLE") {
      res.status(503).json({
        error: "SOURCE_UNAVAILABLE",
        message: SYSTEM_MESSAGES.SOURCE_UNAVAILABLE,
        result,
      });
      return;
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getSourceHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const logs = await SyncLogModel.find({ sourceId: String(req.params.id) })
      .sort({ startedAt: -1 })
      .limit(limit)
      .lean();
    res.json({
      sourceId: String(req.params.id),
      count: logs.length,
      statusMessage: logs.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      logs,
    });
  } catch (err) {
    next(err);
  }
}
