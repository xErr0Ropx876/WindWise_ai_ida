import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { ensureAllIndexes, SimulationResultModel, SimulationRunModel } from "../models/index.js";
import { mlClient } from "../services/mlClient.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase6_test";
const app = createApp();

describe("Phase 6 Digital Twin Simulation Persistence", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase6 Engineer",
      email: "phase6@windwise.test",
      password: "StrongPassword123!",
      role: "engineer",
    });
    token = reg.body.token;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("executes what-if simulation, persists run + result, and serves history", async () => {
    vi.spyOn(mlClient, "simulateWhatIf").mockResolvedValueOnce({
      classification: "COUNTERFACTUAL_SCENARIO",
      simulation_engine: "floris_wake",
      model_id: "floris-gch-kelmarsh-6wt",
      model_version: "4.7",
      executed_at_utc: "2026-12-16T17:15:00Z",
      baseline_record: {
        source_id: "kelmarsh_2017_scada",
        turbine_id: "Kelmarsh 3",
        observation_timestamp: "2017-11-12T10:00:00Z",
        wind_speed_ms: 8.5,
        wind_direction_deg: 225.0,
        ambient_temp_c: 9.0,
        hub_height_m: 68.5,
      },
      scenario_inputs: {
        wind_speed_ms: 7.65,
        wind_direction_deg: 225.0,
        ambient_temp_c: 9.0,
        yaw_misalignment_deg: 5.0,
        availability_pct: 100.0,
        duration_hours: 2.0,
      },
      baseline_predicted_power_kw: 1080.5,
      scenario_predicted_power_kw: 810.2,
      absolute_difference_kw: -270.3,
      relative_difference_pct: -25.02,
      simulation_duration_hours: 2.0,
      energy_impact_mwh: -0.5406,
      out_of_domain_warnings: [],
      assumptions: ["Kelmarsh 6-turbine layout"],
      limitations: ["Representative Ct curve"],
    });

    const res = await request(app)
      .post("/api/simulations/what-if")
      .set("Authorization", `Bearer ${token}`)
      .send({
        turbineId: "Kelmarsh 3",
        simulationEngine: "floris_wake",
        windSpeedDeltaPct: -10,
        yawMisalignmentDeg: 5,
        durationHours: 2,
      });

    expect(res.status).toBe(201);
    expect(res.body.runId).toMatch(/^SIM-/);
    expect(await SimulationRunModel.countDocuments()).toBe(1);
    expect(await SimulationResultModel.countDocuments()).toBe(1);

    const hist = await request(app)
      .get("/api/simulations/history")
      .set("Authorization", `Bearer ${token}`);
    expect(hist.status).toBe(200);
    expect(hist.body.count).toBe(1);
  });
});
