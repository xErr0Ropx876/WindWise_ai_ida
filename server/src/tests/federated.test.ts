import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import {
  ensureAllIndexes,
  FederatedClientModel,
  FederatedExperimentModel,
} from "../models/index.js";
import { mlClient } from "../services/mlClient.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase7_test";
const app = createApp();

describe("Phase 7 Federated Learning Persistence & Labelling", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase7 Engineer",
      email: "phase7@windwise.test",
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

  it("persists Flower FedAvg metadata & client metrics without raw SCADA storage", async () => {
    vi.spyOn(mlClient, "runFederatedExperiment").mockResolvedValueOnce({
      experiment_id: "FL-TEST0001",
      classification: "FEDERATED_MODEL_RESULT",
      participant_type: "SIMULATED_PARTITIONED_KELMARSH",
      experiment_label: "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA",
      aggregation_algorithm: "Flower FedAvg",
      model_architecture: "PyTorch WindPowerMLP",
      model_version: "1.0.0",
      privacy_config: { raw_scada_shared_centrally: false, dp_noise_std: 0.01 },
      comparison_metrics: {
        centralized_pytorch: { rmse_kw: 78.2, r2: 0.985 },
        local_only_mean_own_test_rmse_kw: 84.1,
        local_only_mean_cross_fleet_rmse_kw: 96.4,
        federated_fedavg_global: { rmse_kw: 80.5, r2: 0.984 },
      },
      round_metrics: [
        { round: 1, participating_clients: ["Kelmarsh 1", "Kelmarsh 2"], global_test_rmse_kw: 140.2 },
        { round: 2, participating_clients: ["Kelmarsh 1", "Kelmarsh 2"], global_test_rmse_kw: 80.5 },
      ],
      clients: [
        {
          client_id: "Kelmarsh 1",
          dataset_slice_label: "Kelmarsh 2017 normal-operation partition (Kelmarsh 1)",
          train_samples: 35000,
          eval_samples: 7600,
          local_own_test_metrics: { rmse_kw: 82.0 },
          local_cross_fleet_test_metrics: { rmse_kw: 95.0 },
          global_fedavg_on_client_test_metrics: { rmse_kw: 80.1 },
        },
      ],
      limitations: ["Simulated partition only"],
    });

    const res = await request(app)
      .post("/api/federated/experiments")
      .set("Authorization", `Bearer ${token}`)
      .send({ numRounds: 2, localEpochs: 1, dpNoiseStd: 0.01 });

    expect(res.status).toBe(201);
    expect(res.body.experiment_id).toBe("FL-TEST0001");
    expect(await FederatedExperimentModel.countDocuments()).toBe(1);
    expect(await FederatedClientModel.countDocuments()).toBe(1);

    const metrics = await request(app)
      .get("/api/federated/experiments/FL-TEST0001/metrics")
      .set("Authorization", `Bearer ${token}`);
    expect(metrics.status).toBe(200);
    expect(metrics.body.experimentLabel).toBe(
      "SIMULATED FEDERATED EXPERIMENT USING PARTITIONED KELMARSH DATA"
    );
  });
});
