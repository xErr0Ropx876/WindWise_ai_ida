import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { AuthenticatedRequest } from "../middleware/auth.js";
import {
  AiInvestigationModel,
  FederatedClientModel,
  FederatedExperimentModel,
  MaintenanceLogModel,
  SimulationResultModel,
  SimulationRunModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { emitRealTimeEvent } from "../sockets/socketGateway.js";
import { SourceClassification, SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export const whatIfSimulationSchema = z.object({
  turbineId: z.string().min(1).default("Kelmarsh 3"),
  baselineTimestamp: z.string().optional(),
  simulationEngine: z
    .enum(["lgbm_counterfactual", "windpowerlib_physics", "floris_wake"])
    .default("lgbm_counterfactual"),
  windSpeedDeltaPct: z.number().min(-100).max(200).default(0),
  windDirectionDeltaDeg: z.number().min(-360).max(360).default(0),
  ambientTempDeltaC: z.number().min(-40).max(40).default(0),
  yawMisalignmentDeg: z.number().min(-45).max(45).default(0),
  availabilityPct: z.number().min(0).max(100).default(100),
  hubHeightOverrideM: z.number().gt(10).lte(200).optional(),
  durationHours: z.number().gt(0).lte(720).default(1),
});

export async function getSimulationBaseline(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const turbineId = String(req.query.turbineId || "Kelmarsh 3");
    const timestamp = req.query.timestamp ? String(req.query.timestamp) : undefined;
    const baseline = await mlClient.getSimulationBaseline(turbineId, timestamp);
    res.json(baseline);
  } catch (err) {
    next(err);
  }
}

export async function runWhatIfSimulation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const body = req.body as z.infer<typeof whatIfSimulationSchema>;
    const sim = (await mlClient.simulateWhatIf({
      turbine_id: body.turbineId,
      baseline_timestamp: body.baselineTimestamp,
      simulation_engine: body.simulationEngine,
      wind_speed_delta_pct: body.windSpeedDeltaPct,
      wind_direction_delta_deg: body.windDirectionDeltaDeg,
      ambient_temp_delta_c: body.ambientTempDeltaC,
      yaw_misalignment_deg: body.yawMisalignmentDeg,
      availability_pct: body.availabilityPct,
      hub_height_override_m: body.hubHeightOverrideM,
      duration_hours: body.durationHours,
    })) as Record<string, unknown>;

    const runId = `SIM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const baseRec = sim.baseline_record as Record<string, unknown>;

    await SimulationRunModel.create({
      runId,
      requestedBy: req.user.userId,
      classification: SourceClassification.COUNTERFACTUAL_SCENARIO,
      simulationEngine: String(sim.simulation_engine),
      modelId: String(sim.model_id),
      modelVersion: String(sim.model_version),
      baselineRecordRef: {
        sourceId: String(baseRec.source_id),
        turbineId: String(baseRec.turbine_id),
        observationTimestamp: new Date(String(baseRec.observation_timestamp)),
      },
      scenarioParameters: sim.scenario_inputs as Record<string, unknown>,
      assumptions: (sim.assumptions as string[]) ?? [],
      outOfDomainWarnings: (sim.out_of_domain_warnings as string[]) ?? [],
      executionTimestamp: new Date(String(sim.executed_at_utc)),
    });

    await SimulationResultModel.create({
      runId,
      classification: SourceClassification.COUNTERFACTUAL_SCENARIO,
      baselineInputs: baseRec,
      scenarioInputs: sim.scenario_inputs as Record<string, unknown>,
      baselinePredictedPowerKw: Number(sim.baseline_predicted_power_kw),
      scenarioPredictedPowerKw: Number(sim.scenario_predicted_power_kw),
      absoluteDifferenceKw: Number(sim.absolute_difference_kw),
      relativeDifferencePct: Number(sim.relative_difference_pct),
      durationHours: Number(sim.simulation_duration_hours),
      energyImpactMwh: Number(sim.energy_impact_mwh),
      limitations: (sim.limitations as string[]) ?? [],
    });

    emitRealTimeEvent("simulation:completed", {
      runId,
      simulationEngine: sim.simulation_engine,
      turbineId: baseRec.turbine_id,
      energyImpactMwh: sim.energy_impact_mwh,
    });

    res.status(201).json({ runId, ...sim });
  } catch (err) {
    next(err);
  }
}

export async function getSimulationHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const runs = await SimulationRunModel.find().sort({ executionTimestamp: -1 }).limit(limit).lean();
    res.json({
      count: runs.length,
      statusMessage: runs.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      runs,
    });
  } catch (err) {
    next(err);
  }
}

export async function getSimulationById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [run, result] = await Promise.all([
      SimulationRunModel.findOne({ runId: req.params.id }).lean(),
      SimulationResultModel.findOne({ runId: req.params.id }).lean(),
    ]);
    if (!run) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json({ run, result });
  } catch (err) {
    next(err);
  }
}

// --- Federated Learning (Phase 7 Flower + PyTorch) ---
export const federatedRunSchema = z.object({
  numRounds: z.number().int().min(1).max(15).default(4),
  localEpochs: z.number().int().min(1).max(5).default(1),
  clientFraction: z.number().gt(0.2).lte(1.0).default(1.0),
  dpNoiseStd: z.number().min(0).max(0.2).default(0),
  dpClipNorm: z.number().gt(0).max(20).optional(),
  maxRowsPerClient: z.number().int().min(500).max(50000).default(6000),
});

export async function getFederatedBaseline(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const baseline = await mlClient.getFederatedBaseline();
    res.json(baseline);
  } catch (err) {
    next(err);
  }
}

export async function listFederatedExperiments(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const experiments = await FederatedExperimentModel.find().sort({ createdAt: -1 }).lean();
    res.json({
      count: experiments.length,
      statusMessage: experiments.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      experiments,
    });
  } catch (err) {
    next(err);
  }
}

export async function createFederatedExperiment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = req.body as z.infer<typeof federatedRunSchema>;
    const flRes = (await mlClient.runFederatedExperiment({
      num_rounds: body.numRounds,
      local_epochs: body.localEpochs,
      client_fraction: body.clientFraction,
      dp_noise_std: body.dpNoiseStd,
      dp_clip_norm: body.dpClipNorm,
      max_rows_per_client: body.maxRowsPerClient,
    })) as Record<string, unknown>;

    const experimentId = String(flRes.experiment_id);
    const roundMetrics = (flRes.round_metrics as Array<Record<string, unknown>>) ?? [];
    const clients = (flRes.clients as Array<Record<string, unknown>>) ?? [];

    await FederatedExperimentModel.create({
      experimentId,
      classification: SourceClassification.FEDERATED_MODEL_RESULT,
      participantType: "SIMULATED_PARTITIONED_KELMARSH",
      experimentLabel: String(flRes.experiment_label),
      aggregationAlgorithm: String(flRes.aggregation_algorithm),
      modelArchitecture: String(flRes.model_architecture),
      modelVersion: String(flRes.model_version),
      totalRounds: roundMetrics.length,
      completedRounds: roundMetrics.length,
      status: "COMPLETED",
      privacyConfig: (flRes.privacy_config as Record<string, unknown>) ?? {},
      roundMetrics,
      comparisonMetrics: (flRes.comparison_metrics as Record<string, unknown>) ?? {},
      limitations: (flRes.limitations as string[]) ?? [],
    });

    // Store client metadata/metrics ONLY (never raw SCADA data)
    for (const c of clients) {
      await FederatedClientModel.create({
        experimentId,
        clientId: String(c.client_id),
        participantType: "SIMULATED_PARTITIONED_KELMARSH",
        datasetSliceLabel: String(c.dataset_slice_label),
        trainSamples: Number(c.train_samples),
        evalSamples: Number(c.eval_samples),
        localMetrics: {
          localOwnTest: c.local_own_test_metrics,
          localCrossFleet: c.local_cross_fleet_test_metrics,
          globalFedAvgOnClient: c.global_fedavg_on_client_test_metrics,
        },
      });
    }

    for (const rm of roundMetrics) {
      emitRealTimeEvent("federated:round_completed", {
        experimentId,
        round: rm.round,
        globalTestRmseKw: rm.global_test_rmse_kw,
      });
    }

    res.status(201).json(flRes);
  } catch (err) {
    next(err);
  }
}

export async function getFederatedExperimentById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const exp = await FederatedExperimentModel.findOne({ experimentId: req.params.id }).lean();
    if (!exp) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(exp);
  } catch (err) {
    next(err);
  }
}

export async function getFederatedExperimentMetrics(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const exp = await FederatedExperimentModel.findOne({ experimentId: req.params.id })
      .select("experimentId roundMetrics comparisonMetrics participantType experimentLabel")
      .lean();
    if (!exp) {
      res.status(404).json({ error: "NOT_FOUND", message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE });
      return;
    }
    res.json(exp);
  } catch (err) {
    next(err);
  }
}

// --- Gemini AI Operations (Phase 5/8 full orchestration) ---
export async function aiNotReady(req: Request, res: Response): Promise<void> {
  res.status(501).json({
    error: "AI_PHASE_PENDING",
    endpoint: req.originalUrl,
    message: "Gemini multi-agent orchestration and multimodal inspection will be enabled in Phases 5 and 8.",
  });
}

export async function listAiInvestigations(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const items = await AiInvestigationModel.find({ userId: req.user?.userId })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ count: items.length, investigations: items });
  } catch (err) {
    next(err);
  }
}

// --- Maintenance Centre (MILP + recommendations via Phase 1 ML Service + Operator Logs in MongoDB) ---
export async function getMaintenancePriorities(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const maxInspectionHours = Number(req.query.maxHours) || 24.0;
    const maxInterventions = Number(req.query.maxInterventions) || 10;
    const electricityPricePerMwh = Number(req.query.price) || 65.0;
    const recoveryEfficiency = Number(req.query.recoveryEfficiency) || 0.6;

    const [optimization, recommendations] = await Promise.all([
      mlClient.optimize({
        use_kelmarsh_baseline: true,
        max_inspection_hours: maxInspectionHours,
        max_interventions: maxInterventions,
        electricity_price_per_mwh: electricityPricePerMwh,
        recovery_efficiency: recoveryEfficiency,
      }),
      mlClient.kelmarshRecommendations(new URLSearchParams({ limit: "50" })),
    ]);

    res.json({
      optimization,
      recommendations,
    });
  } catch (err) {
    next(err);
  }
}

export const maintenanceLogSchema = z.object({
  turbineId: z.string().min(1),
  episodeId: z.string().optional(),
  status: z.enum(["OPEN", "IN_REVIEW", "SCHEDULED", "COMPLETED", "DISMISSED"]).default("OPEN"),
  notes: z.string().min(3).max(2000),
  estimatedHours: z.number().min(0).max(500).optional(),
});

export async function createMaintenanceInvestigation(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      res.status(401).json({ error: "UNAUTHORIZED" });
      return;
    }
    const body = req.body as z.infer<typeof maintenanceLogSchema>;
    const doc = await MaintenanceLogModel.create({
      ...body,
      operatorId: req.user.userId,
      operatorName: req.user.name,
      loggedAt: new Date(),
    });
    res.status(201).json(doc);
  } catch (err) {
    next(err);
  }
}

export async function getMaintenanceHistory(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const logs = await MaintenanceLogModel.find().sort({ loggedAt: -1 }).limit(limit).lean();
    res.json({
      count: logs.length,
      statusMessage: logs.length === 0 ? SYSTEM_MESSAGES.NO_DATA_AVAILABLE : null,
      logs,
    });
  } catch (err) {
    next(err);
  }
}
