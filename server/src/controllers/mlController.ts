import { NextFunction, Request, Response } from "express";
import { AnomalyModel } from "../models/index.js";
import {
  runCompatibleScadaPipeline,
  runTelemetryAnomalyPipeline,
} from "../services/inferenceOrchestrator.js";
import { mlClient } from "../services/mlClient.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export async function listModels(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.listModels();
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getModelById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.getModel(String(req.params.id));
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function predictPower(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = req.body?.observations
      ? await mlClient.predictBatch(req.body)
      : await mlClient.predictSingle(req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function detectAnomaly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.detectAnomalies(req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function explainPrediction(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.explain(req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function getModelEvaluations(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.getEvaluations();
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function detectTelemetryAnomaly(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const data = await mlClient.detectTelemetryAnomalies(req.body);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function runTelemetryPipelineEndpoint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sourceId = String(req.body?.sourceId || "thingspeak_wind_3596991");
    const turbineId = req.body?.turbineId ? String(req.body.turbineId) : undefined;
    const limit = req.body?.limit ? Number(req.body.limit) : 200;
    const out = await runTelemetryAnomalyPipeline({ sourceId, turbineId, limit });
    res.json(out);
  } catch (err) {
    next(err);
  }
}

export async function runScadaPipelineEndpoint(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sourceId = String(req.body?.sourceId || "");
    const turbineId = String(req.body?.turbineId || "");
    if (!sourceId || !turbineId) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "sourceId and turbineId are required." });
      return;
    }
    const out = await runCompatibleScadaPipeline({
      sourceId,
      turbineId,
      limit: req.body?.limit ? Number(req.body.limit) : 200,
    });
    res.json(out);
  } catch (err) {
    next(err);
  }
}

export async function listStoredTelemetryAnomalies(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {};
    if (req.query.sourceId) filter.sourceId = String(req.query.sourceId);
    if (req.query.turbineId) filter.turbineId = String(req.query.turbineId);
    const anomalies = await AnomalyModel.find(filter).sort({ startTime: -1 }).limit(100).lean();
    res.json({
      count: anomalies.length,
      statusMessage: anomalies.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      anomalies,
    });
  } catch (err) {
    next(err);
  }
}
