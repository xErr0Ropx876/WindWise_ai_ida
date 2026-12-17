import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { HttpError } from "../middleware/errorHandler.js";
import {
  AlertModel,
  AnomalyModel,
  ensureAllIndexes,
  PredictionModel,
  SensorReadingModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";
import { SourceClassification } from "../types/sourceTypes.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase4_test";
const app = createApp();

describe("Phase 4 Live ML Inference & Compatibility Orchestration", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase4 Operator",
      email: "phase4@windwise.test",
      password: "StrongPassword123!",
      role: "operator",
    });
    token = reg.body.token;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("rejects incompatible telemetry from Kelmarsh LightGBM, runs Pipeline C, persists alerts, and acknowledges them", async () => {
    // Insert 12 actual-schema simulated telemetry docs into isolated test DB
    const baseTime = new Date("2026-11-25T09:00:00Z").getTime();
    await SensorReadingModel.insertMany(
      Array.from({ length: 12 }, (_, idx) => ({
        sourceId: "thingspeak_wind_3596991",
        sourceType: SourceClassification.SIMULATED_TELEMETRY,
        farmId: "thingspeak_ch_3596991",
        turbineId: "ThingSpeak_3596991_SimTurbine",
        observationTimestamp: new Date(baseTime + idx * 60_000),
        ingestionTimestamp: new Date(),
        originalRecordId: String(idx + 1),
        values: {
          wind_speed_ms: 11.5,
          rotor_speed_rpm: 15.0,
          active_power_kw: idx >= 8 ? 0 : 1400,
          gearbox_temp_c: idx >= 8 ? 84.0 : 61.0,
          vibration_mms: idx >= 8 ? 8.5 : 2.0,
        },
        units: { wind_speed_ms: "m/s", active_power_kw: "kW" },
        qualityFlags: ["SIMULATED_PUBLIC_TELEMETRY"],
        validationStatus: "VALID",
        freshnessStatus: "STALE",
        provenance: "Test fixture from ThingSpeak channel schema",
      }))
    );

    vi.spyOn(mlClient, "predictBatch").mockRejectedValueOnce(
      new HttpError(422, "MODEL_INPUT_INCOMPATIBLE", "MODEL INPUT INCOMPATIBLE", {
        errors: ["Source type 'SIMULATED_TELEMETRY' is incompatible with model 'kelmarsh-lgbm-power-v1'."],
      })
    );

    vi.spyOn(mlClient, "detectTelemetryAnomalies").mockResolvedValueOnce({
      model_id: "telemetry-anomaly-v1",
      model_version: "1.0.0",
      anomalous_rows: 4,
      episode_count: 1,
      detector_comparison: { IsolationForest: { flagged_count: 4 } },
      validation_limitations: "Unsupervised scoring only.",
      episodes: [
        {
          episode_id: "TEL-EP-0001",
          turbine_id: "ThingSpeak_3596991_SimTurbine",
          start_time: new Date(baseTime + 8 * 60_000).toISOString(),
          end_time: new Date(baseTime + 11 * 60_000).toISOString(),
          steps: 4,
          duration_hours: 0.05,
          severity: "High",
          mean_iso_score: 0.14,
          mean_lof_score: 1.9,
          max_detector_votes: 3,
          physical_flags: ["HIGH_VIBRATION_MMS>=7.0", "ELEVATED_GEARBOX_TEMP_C>=80"],
          primary_condition: "HIGH_VIBRATION_MMS>=7.0, ELEVATED_GEARBOX_TEMP_C>=80",
        },
      ],
    });

    const res = await request(app)
      .post("/api/ml/run-telemetry-anomaly")
      .set("Authorization", `Bearer ${token}`)
      .send({ sourceId: "thingspeak_wind_3596991", limit: 50 });

    expect(res.status).toBe(200);
    expect(res.body.powerModelCompatibility.status).toBe("MODEL INPUT INCOMPATIBLE");
    expect(res.body.persistedEpisodes).toBe(1);
    expect(res.body.generatedAlerts).toBe(1);

    // Zero fake power predictions created
    expect(await PredictionModel.countDocuments()).toBe(0);
    expect(await AnomalyModel.countDocuments()).toBe(1);

    const alerts = await AlertModel.find().lean();
    expect(alerts).toHaveLength(1);
    expect(alerts[0].acknowledged).toBe(false);

    const ack = await request(app)
      .post(`/api/dashboard/alerts/${String(alerts[0]._id)}/acknowledge`)
      .set("Authorization", `Bearer ${token}`);
    expect(ack.status).toBe(200);
    expect(ack.body.acknowledged).toBe(true);
  });
});
