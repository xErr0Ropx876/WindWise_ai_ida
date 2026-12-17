import { Type, FunctionDeclaration } from "@google/genai";
import { z } from "zod";
import {
  AnomalyModel,
  DataSourceModel,
  ElexonEnergyRecordModel,
  EnergyRecordModel,
  SensorReadingModel,
  WeatherReadingModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";

export interface ExecutedToolLog {
  name: string;
  args: Record<string, unknown>;
  status: "OK" | "EMPTY" | "ERROR";
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "get_turbine_readings",
    description:
      "Retrieve actual recorded SCADA or telemetry readings for a turbine from Kelmarsh 2017 historical SCADA or ingested external sources.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        turbineId: { type: Type.STRING, description: "e.g. 'Kelmarsh 3' or 'ThingSpeak_3596991_SimTurbine'" },
        sourceScope: { type: Type.STRING, description: "'historical_kelmarsh' or 'ingested_external'" },
        startTime: { type: Type.STRING, description: "Optional ISO start timestamp" },
        endTime: { type: Type.STRING, description: "Optional ISO end timestamp" },
        limit: { type: Type.NUMBER, description: "Max records (1-50)" },
      },
      required: ["turbineId"],
    },
  },
  {
    name: "get_wind_farm_summary",
    description: "Get Kelmarsh Wind Farm fleet KPIs, static turbine metadata, and data quality summary.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "get_power_performance",
    description: "Retrieve actual vs ML-expected power and residual performance records for a turbine.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        turbineId: { type: Type.STRING, description: "e.g. 'Kelmarsh 3'" },
        anomaliesOnly: { type: Type.BOOLEAN },
        limit: { type: Type.NUMBER },
      },
      required: ["turbineId"],
    },
  },
  {
    name: "get_anomaly_details",
    description: "Retrieve detected persistent anomaly episodes and stored telemetry anomalies.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        turbineId: { type: Type.STRING },
        severity: { type: Type.STRING, description: "Critical | High | Medium | Low" },
        limit: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "get_shap_explanation",
    description: "Compute exact SHAP TreeExplainer feature attributions for a specific operating condition.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        windSpeedMs: { type: Type.NUMBER },
        windDirectionDeg: { type: Type.NUMBER },
        ambientTempC: { type: Type.NUMBER },
        hubHeightM: { type: Type.NUMBER },
        hour: { type: Type.NUMBER },
        month: { type: Type.NUMBER },
      },
      required: ["windSpeedMs", "windDirectionDeg", "ambientTempC", "hour", "month"],
    },
  },
  {
    name: "get_weather_conditions",
    description: "Retrieve ingested Open-Meteo gridded weather observations and forecasts.",
    parameters: {
      type: Type.OBJECT,
      properties: { limit: { type: Type.NUMBER } },
    },
  },
  {
    name: "get_energy_generation",
    description: "Retrieve ingested regional electricity generation records (India Energy Atlas / ENTSO-E).",
    parameters: {
      type: Type.OBJECT,
      properties: { limit: { type: Type.NUMBER } },
    },
  },
  {
    name: "get_model_metrics",
    description: "Retrieve preserved model comparison metrics, wind-bin errors, and feature importance.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "run_what_if_simulation",
    description:
      "Run a counterfactual single-point LightGBM calculation on modified environmental parameters (never invent numbers).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        windSpeedMs: { type: Type.NUMBER },
        windDirectionDeg: { type: Type.NUMBER },
        ambientTempC: { type: Type.NUMBER },
        hubHeightM: { type: Type.NUMBER },
        hour: { type: Type.NUMBER },
        month: { type: Type.NUMBER },
        recordReference: { type: Type.STRING },
      },
      required: ["windSpeedMs", "windDirectionDeg", "ambientTempC", "hour", "month"],
    },
  },
  {
    name: "get_maintenance_priorities",
    description: "Run SciPy MILP optimizer and retrieve deterministic advisory maintenance recommendations.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        maxInspectionHours: { type: Type.NUMBER },
        maxInterventions: { type: Type.NUMBER },
        recoveryEfficiency: { type: Type.NUMBER },
      },
    },
  },
  {
    name: "compare_turbines",
    description: "Compare fleet-wide turbine performance KPIs across Kelmarsh 1-6.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: "get_data_source_status",
    description: "Inspect connection status, freshness, and latest timestamps of registered external APIs.",
    parameters: { type: Type.OBJECT, properties: {} },
  },
];

const clampLimit = (v: unknown, def = 15, max = 50) =>
  Math.min(Math.max(Number(v) || def, 1), max);

export async function executeAuthorizedTool(
  name: string,
  rawArgs: Record<string, unknown>
): Promise<{ output: unknown; status: "OK" | "EMPTY" | "ERROR" }> {
  try {
    switch (name) {
      case "get_turbine_readings": {
        const schema = z.object({
          turbineId: z.string().min(1),
          sourceScope: z.enum(["historical_kelmarsh", "ingested_external"]).optional(),
          startTime: z.string().optional(),
          endTime: z.string().optional(),
          limit: z.number().optional(),
        });
        const args = schema.parse(rawArgs);
        const limit = clampLimit(args.limit, 15, 50);

        if (args.sourceScope === "ingested_external" || args.turbineId.startsWith("ThingSpeak")) {
          const rows = await SensorReadingModel.find({ turbineId: args.turbineId })
            .sort({ observationTimestamp: -1 })
            .limit(limit)
            .lean();
          return rows.length
            ? { output: { count: rows.length, records: rows }, status: "OK" }
            : { output: { message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE }, status: "EMPTY" };
        }

        const q = new URLSearchParams({ turbine_id: args.turbineId, limit: String(limit) });
        if (args.startTime) q.set("start_time", args.startTime);
        if (args.endTime) q.set("end_time", args.endTime);
        const res = await mlClient.kelmarshReadings(q);
        return { output: res, status: (res.total as number) > 0 ? "OK" : "EMPTY" };
      }

      case "get_wind_farm_summary":
      case "compare_turbines": {
        const res = await mlClient.kelmarshSummary();
        return { output: res, status: "OK" };
      }

      case "get_power_performance": {
        const schema = z.object({
          turbineId: z.string().min(1),
          anomaliesOnly: z.boolean().optional(),
          limit: z.number().optional(),
        });
        const args = schema.parse(rawArgs);
        const q = new URLSearchParams({
          turbine_id: args.turbineId,
          limit: String(clampLimit(args.limit, 20, 50)),
        });
        if (args.anomaliesOnly) q.set("anomalies_only", "true");
        const res = await mlClient.kelmarshReadings(q);
        return { output: res, status: (res.total as number) > 0 ? "OK" : "EMPTY" };
      }

      case "get_anomaly_details": {
        const schema = z.object({
          turbineId: z.string().optional(),
          severity: z.string().optional(),
          limit: z.number().optional(),
        });
        const args = schema.parse(rawArgs);
        const limit = clampLimit(args.limit, 15, 50);

        const q = new URLSearchParams({ limit: String(limit) });
        if (args.turbineId) q.set("turbine_id", args.turbineId);
        if (args.severity) q.set("severity", args.severity);

        const [kelmarshEp, mongoAnom] = await Promise.all([
          mlClient.kelmarshEpisodes(q).catch(() => ({ total: 0, items: [] })),
          AnomalyModel.find(args.turbineId ? { turbineId: args.turbineId } : {})
            .sort({ startTime: -1 })
            .limit(limit)
            .lean(),
        ]);

        return {
          output: { kelmarshEpisodes: kelmarshEp, ingestedTelemetryAnomalies: mongoAnom },
          status:
            ((kelmarshEp as { total?: number }).total ?? 0) > 0 || mongoAnom.length > 0
              ? "OK"
              : "EMPTY",
        };
      }

      case "get_shap_explanation": {
        const schema = z.object({
          windSpeedMs: z.number().min(0).max(40),
          windDirectionDeg: z.number().min(0).lt(360),
          ambientTempC: z.number().min(-40).max(55),
          hubHeightM: z.number().min(10).max(200).optional(),
          hour: z.number().int().min(0).max(23),
          month: z.number().int().min(1).max(12),
        });
        const a = schema.parse(rawArgs);
        const res = await mlClient.explain({
          wind_speed_ms: a.windSpeedMs,
          wind_direction_deg: a.windDirectionDeg,
          ambient_temp_c: a.ambientTempC,
          hub_height_m: a.hubHeightM ?? 78.5,
          hour: a.hour,
          month: a.month,
        });
        return { output: res, status: "OK" };
      }

      case "get_weather_conditions": {
        const limit = clampLimit(rawArgs.limit, 16, 48);
        const rows = await WeatherReadingModel.find()
          .sort({ observationTimestamp: -1 })
          .limit(limit)
          .lean();
        return rows.length
          ? { output: { count: rows.length, records: rows }, status: "OK" }
          : { output: { message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE }, status: "EMPTY" };
      }

      case "get_energy_generation": {
        const limit = clampLimit(rawArgs.limit, 20, 50);
        const [elexonRows, otherRows] = await Promise.all([
          ElexonEnergyRecordModel.find({ recordKind: "CURRENT_SNAPSHOT" })
            .sort({ retrievedAt: -1, currentUsage: -1 })
            .limit(limit)
            .lean(),
          EnergyRecordModel.find().sort({ observationTimestamp: -1 }).limit(limit).lean(),
        ]);
        const hasAny = elexonRows.length > 0 || otherRows.length > 0;
        return hasAny
          ? { output: { elexonGbCurrent: elexonRows, otherRegionalEnergy: otherRows }, status: "OK" }
          : { output: { message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE }, status: "EMPTY" };
      }

      case "get_model_metrics": {
        const res = await mlClient.getEvaluations();
        return { output: res, status: "OK" };
      }

      case "run_what_if_simulation": {
        const schema = z.object({
          windSpeedMs: z.number().min(0).max(40),
          windDirectionDeg: z.number().min(0).lt(360),
          ambientTempC: z.number().min(-40).max(55),
          hubHeightM: z.number().min(10).max(200).optional(),
          hour: z.number().int().min(0).max(23),
          month: z.number().int().min(1).max(12),
          recordReference: z.string().optional(),
        });
        const a = schema.parse(rawArgs);
        const res = await mlClient.predictSingle({
          source_type: "COUNTERFACTUAL_SCENARIO",
          wind_speed_ms: a.windSpeedMs,
          wind_direction_deg: a.windDirectionDeg,
          ambient_temp_c: a.ambientTempC,
          hub_height_m: a.hubHeightM ?? 78.5,
          hour: a.hour,
          month: a.month,
          record_reference: a.recordReference,
        });
        return { output: res, status: "OK" };
      }

      case "get_maintenance_priorities": {
        const schema = z.object({
          maxInspectionHours: z.number().positive().max(500).optional(),
          maxInterventions: z.number().int().positive().max(100).optional(),
          recoveryEfficiency: z.number().positive().max(1).optional(),
        });
        const a = schema.parse(rawArgs);
        const [opt, recs] = await Promise.all([
          mlClient.optimize({
            use_kelmarsh_baseline: true,
            max_inspection_hours: a.maxInspectionHours ?? 24.0,
            max_interventions: a.maxInterventions ?? 10,
            recovery_efficiency: a.recoveryEfficiency ?? 0.6,
          }),
          mlClient.kelmarshRecommendations(new URLSearchParams({ limit: "15" })),
        ]);
        return { output: { optimization: opt, recommendations: recs }, status: "OK" };
      }

      case "get_data_source_status": {
        const sources = await DataSourceModel.find()
          .select(
            "sourceId name provider sourceClassification connectionStatus freshnessStatus latestObservationAt lastSyncAt lastError"
          )
          .lean();
        return sources.length
          ? { output: { count: sources.length, sources }, status: "OK" }
          : { output: { message: SYSTEM_MESSAGES.NO_DATA_AVAILABLE }, status: "EMPTY" };
      }

      default:
        return { output: { error: `Unauthorized or unknown tool '${name}'.` }, status: "ERROR" };
    }
  } catch (err) {
    return {
      output: { error: err instanceof Error ? err.message : "Tool execution failed" },
      status: "ERROR",
    };
  }
}
