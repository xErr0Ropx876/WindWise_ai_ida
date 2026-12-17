import { NextFunction, Request, Response } from "express";
import { AuthenticatedRequest } from "../middleware/auth.js";
import {
  AlertModel,
  AnomalyModel,
  DataSourceModel,
  PredictionModel,
  SensorReadingModel,
  TurbineModel,
  WindFarmModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { SourceClassification, SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export async function getDashboardSummary(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [
      registeredFarmsCount,
      registeredTurbinesCount,
      dataSources,
      latestSensor,
      recentPredictionsCount,
      liveAnomaliesCount,
      openAlertsCount,
    ] = await Promise.all([
      WindFarmModel.countDocuments(),
      TurbineModel.countDocuments(),
      DataSourceModel.find().sort({ sourceId: 1 }).lean(),
      SensorReadingModel.findOne().sort({ observationTimestamp: -1 }).lean(),
      PredictionModel.countDocuments(),
      AnomalyModel.countDocuments(),
      AlertModel.countDocuments({ acknowledged: false }),
    ]);

    let mlServiceStatus: "CONNECTED" | "UNAVAILABLE" = "UNAVAILABLE";
    let historicalSummary: Record<string, unknown> | null = null;
    let preservedEvaluations: Record<string, unknown> | null = null;

    try {
      await mlClient.health();
      mlServiceStatus = "CONNECTED";
      [historicalSummary, preservedEvaluations] = await Promise.all([
        mlClient.kelmarshSummary(),
        mlClient.getEvaluations(),
      ]);
    } catch {
      mlServiceStatus = "UNAVAILABLE";
    }

    res.json({
      registeredOperational: {
        farmsCount: registeredFarmsCount,
        turbinesCount: registeredTurbinesCount,
        predictionsCount: recentPredictionsCount,
        anomaliesCount: liveAnomaliesCount,
        openAlertsCount,
        latestSensorObservation: latestSensor
          ? {
              sourceId: latestSensor.sourceId,
              sourceType: latestSensor.sourceType,
              turbineId: latestSensor.turbineId,
              observationTimestamp: latestSensor.observationTimestamp,
              freshnessStatus: latestSensor.freshnessStatus,
            }
          : null,
        statusMessage:
          registeredFarmsCount === 0 && !latestSensor ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      },
      dataSources,
      mlService: {
        status: mlServiceStatus,
        message: mlServiceStatus === "UNAVAILABLE" ? SYSTEM_MESSAGES.INFERENCE_SERVICE_UNAVAILABLE : null,
      },
      historicalResearch: historicalSummary
        ? {
            sourceClassification: SourceClassification.HISTORICAL_OBSERVED,
            summary: historicalSummary,
            evaluations: preservedEvaluations,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
}

export async function getDashboardPerformance(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const evaluations = await mlClient.getEvaluations();
    const summary = await mlClient.kelmarshSummary();
    res.json({
      sourceClassification: SourceClassification.HISTORICAL_OBSERVED,
      evaluations,
      summary,
    });
  } catch (err) {
    next(err);
  }
}

export async function getDashboardAlerts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const alerts = await AlertModel.find().sort({ observedAt: -1 }).limit(limit).lean();
    res.json({
      count: alerts.length,
      statusMessage: alerts.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      alerts,
    });
  } catch (err) {
    next(err);
  }
}

export async function acknowledgeAlert(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const updated = await AlertModel.findByIdAndUpdate(
      String(req.params.id),
      {
        $set: {
          acknowledged: true,
          acknowledgedBy: req.user?.email ?? "operator",
          acknowledgedAt: new Date(),
        },
      },
      { new: true }
    ).lean();
    if (!updated) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(updated);
  } catch (err) {
    next(err);
  }
}
