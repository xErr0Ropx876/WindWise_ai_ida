import { HttpError } from "../middleware/errorHandler.js";
import {
  AlertModel,
  AnomalyModel,
  PredictionModel,
  SensorReadingModel,
  TurbineModel,
} from "../models/index.js";
import { emitRealTimeEvent } from "../sockets/socketGateway.js";
import { SourceClassification, SYSTEM_MESSAGES } from "../types/sourceTypes.js";
import { mlClient } from "./mlClient.js";

export async function runTelemetryAnomalyPipeline(params: {
  sourceId: string;
  turbineId?: string;
  limit?: number;
}) {
  const filter: Record<string, unknown> = { sourceId: params.sourceId };
  if (params.turbineId) filter.turbineId = params.turbineId;

  const readings = await SensorReadingModel.find(filter)
    .sort({ observationTimestamp: -1 })
    .limit(Math.min(params.limit ?? 200, 1000))
    .lean();

  if (readings.length === 0) {
    return {
      status: SYSTEM_MESSAGES.NO_DATA_AVAILABLE,
      powerModelCompatibility: {
        modelId: "kelmarsh-lgbm-power-v1",
        status: SYSTEM_MESSAGES.PREDICTION_NOT_AVAILABLE,
        reason: SYSTEM_MESSAGES.NO_DATA_AVAILABLE,
      },
      telemetryAnomalyResult: null,
    };
  }

  const ordered = [...readings].reverse();
  const sourceType = ordered[0].sourceType;

  // 1. Explicitly check compatibility with Kelmarsh LightGBM (never force incompatible feeds)
  let powerCompatibility: Record<string, unknown> = {
    modelId: "kelmarsh-lgbm-power-v1",
    status: "COMPATIBLE",
    errors: [],
  };

  try {
    await mlClient.predictBatch({
      source_id: params.sourceId,
      source_type: sourceType,
      turbine_rated_power_kw: 2000,
      sampling_interval_minutes: 1,
      observations: ordered.slice(0, 5).map((r) => ({
        turbine_id: r.turbineId,
        timestamp: r.observationTimestamp.toISOString(),
        wind_speed_ms: r.values?.wind_speed_ms ?? null,
        wind_direction_deg: r.values?.wind_direction_deg ?? null,
        ambient_temp_c: r.values?.ambient_temp_c ?? null,
        active_power_kw: r.values?.active_power_kw ?? null,
      })),
    });
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 422) {
      powerCompatibility = {
        modelId: "kelmarsh-lgbm-power-v1",
        status: SYSTEM_MESSAGES.MODEL_INPUT_INCOMPATIBLE,
        errors: (err.details as { errors?: string[] })?.errors ?? [err.message],
      };
    } else {
      throw err;
    }
  }

  // 2. Run Pipeline C dedicated telemetry anomaly model
  const telemetryPayload = {
    source_id: params.sourceId,
    source_type: sourceType,
    observations: ordered.map((r) => ({
      turbine_id: r.turbineId,
      timestamp: r.observationTimestamp.toISOString(),
      wind_speed_ms: r.values?.wind_speed_ms ?? null,
      rotor_speed_rpm: r.values?.rotor_speed_rpm ?? null,
      active_power_kw: r.values?.active_power_kw ?? null,
      gearbox_temp_c: r.values?.gearbox_temp_c ?? null,
      vibration_mms: r.values?.vibration_mms ?? null,
      pitch_angle_deg: r.values?.pitch_angle_deg ?? null,
      yaw_error_deg: r.values?.yaw_error_deg ?? null,
    })),
  };

  const result = (await mlClient.detectTelemetryAnomalies(telemetryPayload)) as {
    model_id: string;
    model_version: string;
    anomalous_rows: number;
    episode_count: number;
    episodes: Array<{
      episode_id: string;
      turbine_id: string;
      start_time: string;
      end_time: string;
      steps: number;
      duration_hours: number;
      severity: "Critical" | "High" | "Medium" | "Low";
      mean_iso_score: number;
      mean_lof_score: number;
      max_detector_votes: number;
      physical_flags: string[];
      primary_condition: string;
    }>;
    detector_comparison: Record<string, unknown>;
    validation_limitations: string;
  };

  // 3. Persist real Anomaly episodes & evidence-based Alerts (deduped by turbine + startTime + sourceId)
  let persistedEpisodes = 0;
  let generatedAlerts = 0;

  for (const ep of result.episodes) {
    const startDt = new Date(ep.start_time);
    const endDt = new Date(ep.end_time);
    const existing = await AnomalyModel.findOne({
      sourceId: params.sourceId,
      turbineId: ep.turbine_id,
      startTime: startDt,
    }).lean();

    if (!existing) {
      await AnomalyModel.create({
        episodeId: ep.episode_id,
        turbineId: ep.turbine_id,
        sourceId: params.sourceId,
        startTime: startDt,
        endTime: endDt,
        steps: ep.steps,
        durationHours: ep.duration_hours,
        primaryCondition: ep.primary_condition,
        severity: ep.severity,
        residualKw: 0,
        anomalyScore: ep.mean_iso_score,
        thresholdKw: 0,
        detectionMethod: `${result.model_id}@${result.model_version}`,
        supportingMeasurements: {
          sourceType,
          meanLofScore: ep.mean_lof_score,
          maxDetectorVotes: ep.max_detector_votes,
          physicalFlags: ep.physical_flags,
        },
      });
      persistedEpisodes++;

      emitRealTimeEvent("anomaly:new", {
        sourceId: params.sourceId,
        turbineId: ep.turbine_id,
        episodeId: ep.episode_id,
        severity: ep.severity,
        startTime: ep.start_time,
        primaryCondition: ep.primary_condition,
      });

      if (ep.severity === "High" || ep.severity === "Critical") {
        const alertDoc = await AlertModel.create({
          alertType: "TELEMETRY_ANOMALY_EPISODE",
          severity: ep.severity,
          sourceId: params.sourceId,
          turbineId: ep.turbine_id,
          eventReferenceId: ep.episode_id,
          ruleId: `${result.model_id}:persistent_consensus`,
          message: `${ep.primary_condition} detected across ${ep.steps} steps on ${ep.turbine_id} (${sourceType}). Advisory review only.`,
          observedAt: endDt,
        });
        generatedAlerts++;
        emitRealTimeEvent("alert:new", {
          alertId: String(alertDoc._id),
          turbineId: ep.turbine_id,
          severity: ep.severity,
          message: alertDoc.message,
          observedAt: endDt,
        });
      }
    }
  }

  return {
    status: "COMPLETED",
    powerModelCompatibility: powerCompatibility,
    telemetryAnomalyResult: result,
    persistedEpisodes,
    generatedAlerts,
  };
}

export async function runCompatibleScadaPipeline(params: {
  sourceId: string;
  turbineId: string;
  limit?: number;
}) {
  const readings = await SensorReadingModel.find({
    sourceId: params.sourceId,
    turbineId: params.turbineId,
  })
    .sort({ observationTimestamp: -1 })
    .limit(Math.min(params.limit ?? 200, 1000))
    .lean();

  if (readings.length === 0) {
    return {
      status: SYSTEM_MESSAGES.NO_DATA_AVAILABLE,
      predictionsCount: 0,
      episodesCount: 0,
    };
  }

  const ordered = [...readings].reverse();
  const turbineMeta = await TurbineModel.findOne({ turbineId: params.turbineId }).lean();
  const ratedPowerKw = turbineMeta?.ratedPowerKw ?? 2050.0;
  const samplingMin = turbineMeta?.samplingIntervalMinutes ?? 10;

  const observations = ordered.map((r) => ({
    turbine_id: r.turbineId,
    timestamp: r.observationTimestamp.toISOString(),
    wind_speed_ms: r.values?.wind_speed_ms ?? null,
    wind_direction_deg: r.values?.wind_direction_deg ?? null,
    ambient_temp_c: r.values?.ambient_temp_c ?? null,
    hub_height_m: turbineMeta?.hubHeightM ?? 78.5,
    active_power_kw: r.values?.active_power_kw ?? null,
    record_id: String(r._id),
  }));

  const predResp = (await mlClient.predictBatch({
    source_id: params.sourceId,
    source_type: ordered[0].sourceType,
    turbine_rated_power_kw: ratedPowerKw,
    sampling_interval_minutes: samplingMin,
    observations,
  })) as {
    model_id: string;
    model_version: string;
    evaluation_reference: Record<string, unknown>;
    predictions: Array<{
      turbine_id: string;
      timestamp: string;
      record_id?: string;
      predicted_power_kw: number;
      raw_predicted_power_kw: number;
      theoretical_power_kw: number;
      residual_kw: number | null;
      out_of_domain: boolean;
      ood_reasons: string[];
    }>;
  };

  let storedPredictions = 0;
  for (const p of predResp.predictions) {
    const obsTs = new Date(p.timestamp);
    const exists = await PredictionModel.findOne({
      modelId: predResp.model_id,
      turbineId: p.turbine_id,
      observationTimestamp: obsTs,
    }).lean();
    if (!exists) {
      await PredictionModel.create({
        modelId: predResp.model_id,
        modelVersion: predResp.model_version,
        sourceClassification: SourceClassification.ML_PREDICTION,
        turbineId: p.turbine_id,
        observationTimestamp: obsTs,
        predictionTimestamp: new Date(),
        inputReadingRefs: p.record_id ? [p.record_id] : [],
        featureValidationStatus: "COMPATIBLE",
        predictedPowerKw: p.predicted_power_kw,
        rawPredictedPowerKw: p.raw_predicted_power_kw,
        theoreticalPowerKw: p.theoretical_power_kw,
        residualKw: p.residual_kw ?? undefined,
        unit: "kW",
        outOfDomain: p.out_of_domain,
        oodReasons: p.ood_reasons,
        evaluationMetadata: predResp.evaluation_reference,
      });
      storedPredictions++;
    }
  }

  if (storedPredictions > 0) {
    emitRealTimeEvent("prediction:new", {
      sourceId: params.sourceId,
      turbineId: params.turbineId,
      modelId: predResp.model_id,
      count: storedPredictions,
    });
  }

  return {
    status: "COMPLETED",
    modelId: predResp.model_id,
    modelVersion: predResp.model_version,
    predictionsCount: predResp.predictions.length,
    storedPredictions,
  };
}
