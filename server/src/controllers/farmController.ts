import { NextFunction, Request, Response } from "express";
import {
  PredictionModel,
  SensorReadingModel,
  TurbineModel,
  WindFarmModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { SourceClassification, SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export async function listFarms(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farms = await WindFarmModel.find().sort({ name: 1 }).lean();
    let historicalKelmarshTurbines: unknown[] = [];
    try {
      const summary = await mlClient.kelmarshSummary();
      historicalKelmarshTurbines = (summary.turbines as unknown[]) ?? [];
    } catch {
      historicalKelmarshTurbines = [];
    }

    res.json({
      registeredFarms: farms,
      historicalReferenceFarms:
        historicalKelmarshTurbines.length > 0
          ? [
              {
                farmId: "kelmarsh-2017-research",
                name: "Kelmarsh Wind Farm (2017 Historical SCADA)",
                country: "UK",
                sourceClassification: SourceClassification.HISTORICAL_OBSERVED,
                turbineCount: historicalKelmarshTurbines.length,
                ratedCapacityKw: 2050 * historicalKelmarshTurbines.length,
                license: "CC BY 4.0 (Zenodo 16807551)",
                turbines: historicalKelmarshTurbines,
              },
            ]
          : [],
      statusMessage:
        farms.length === 0 && historicalKelmarshTurbines.length === 0
          ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE
          : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getFarmById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const farm = await WindFarmModel.findOne({ farmId: req.params.id }).lean();
    if (!farm) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(farm);
  } catch (err) {
    next(err);
  }
}

export async function getFarmTurbines(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const turbines = await TurbineModel.find({ farmId: req.params.id }).sort({ turbineId: 1 }).lean();
    res.json({
      count: turbines.length,
      statusMessage: turbines.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      turbines,
    });
  } catch (err) {
    next(err);
  }
}

export async function listTurbines(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const turbines = await TurbineModel.find().sort({ farmId: 1, turbineId: 1 }).lean();
    res.json({
      count: turbines.length,
      statusMessage: turbines.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      turbines,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTurbineById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const turbine = await TurbineModel.findOne({ turbineId: req.params.id }).lean();
    if (!turbine) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(turbine);
  } catch (err) {
    next(err);
  }
}

export async function getTurbineReadings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 1000);
    const readings = await SensorReadingModel.find({ turbineId: req.params.id })
      .sort({ observationTimestamp: -1 })
      .limit(limit)
      .lean();
    res.json({
      turbineId: req.params.id,
      count: readings.length,
      statusMessage: readings.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      readings,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTurbinePredictions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 1000);
    const predictions = await PredictionModel.find({ turbineId: req.params.id })
      .sort({ observationTimestamp: -1 })
      .limit(limit)
      .lean();
    res.json({
      turbineId: req.params.id,
      count: predictions.length,
      statusMessage: predictions.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      predictions,
    });
  } catch (err) {
    next(err);
  }
}
