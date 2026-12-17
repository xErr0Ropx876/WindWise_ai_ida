import { NextFunction, Request, Response } from "express";
import { EnergyRecordModel, SensorReadingModel, WeatherReadingModel } from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { SourceClassification, SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export async function getPowerPerformance(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = new URLSearchParams();
    if (req.query.turbine_id) params.set("turbine_id", String(req.query.turbine_id));
    if (req.query.start_time) params.set("start_time", String(req.query.start_time));
    if (req.query.end_time) params.set("end_time", String(req.query.end_time));
    if (req.query.limit) params.set("limit", String(req.query.limit));
    if (req.query.offset) params.set("offset", String(req.query.offset));

    const readings = await mlClient.kelmarshReadings(params);
    res.json({
      sourceClassification: SourceClassification.HISTORICAL_OBSERVED,
      ...readings,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAnomalies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const params = new URLSearchParams();
    if (req.query.turbine_id) params.set("turbine_id", String(req.query.turbine_id));
    if (req.query.severity) params.set("severity", String(req.query.severity));
    if (req.query.limit) params.set("limit", String(req.query.limit));
    if (req.query.offset) params.set("offset", String(req.query.offset));

    const episodes = await mlClient.kelmarshEpisodes(params);
    res.json(episodes);
  } catch (err) {
    next(err);
  }
}

export async function getEnergyAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const records = await EnergyRecordModel.find().sort({ observationTimestamp: -1 }).limit(limit).lean();
    res.json({
      sourceClassification: SourceClassification.REGIONAL_ENERGY,
      count: records.length,
      statusMessage: records.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      records,
    });
  } catch (err) {
    next(err);
  }
}

export async function getWeatherAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const filter: Record<string, unknown> = {};
    if (req.query.sourceId) filter.sourceId = String(req.query.sourceId);

    const [records, availableSources] = await Promise.all([
      WeatherReadingModel.find(filter)
        .sort({ observationTimestamp: -1 })
        .limit(limit)
        .lean(),
      WeatherReadingModel.distinct("sourceId"),
    ]);

    res.json({
      count: records.length,
      availableSources,
      statusMessage: records.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      records,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTelemetryAnalytics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const filter: Record<string, unknown> = {};
    if (req.query.sourceId) filter.sourceId = String(req.query.sourceId);
    if (req.query.turbineId) filter.turbineId = String(req.query.turbineId);
    const records = await SensorReadingModel.find(filter)
      .sort({ observationTimestamp: -1 })
      .limit(limit)
      .lean();
    res.json({
      count: records.length,
      statusMessage: records.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      records,
    });
  } catch (err) {
    next(err);
  }
}
