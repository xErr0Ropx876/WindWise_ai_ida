import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { executeAuthorizedTool } from "../ai/toolRegistry.js";
import { ensureAllIndexes } from "../models/index.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase5_test";
const app = createApp();

describe("Phase 5 Gemini AI & Guarded Function Calling", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase5 Engineer",
      email: "phase5@windwise.test",
      password: "StrongPassword123!",
      role: "engineer",
    });
    token = reg.body.token;
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("lists all 6 specialized agents with explicit tool allowlists", async () => {
    const res = await request(app)
      .get("/api/ai/agents")
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.agents).toHaveLength(6);
    const ids = res.body.agents.map((a: { id: string }) => a.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        "weather_intelligence",
        "turbine_performance",
        "anomaly_investigation",
        "maintenance_planning",
        "energy_intelligence",
        "research_assistant",
      ])
    );
  });

  it("returns 503 SOURCE UNAVAILABLE when no Gemini API keys are configured", async () => {
    const { env } = await import("../config/env.js");
    const { resetGeminiKeyPool } = await import("../ai/geminiKeyPool.js");
    const prevPrimary = env.GEMINI_API_KEY;
    const prevBackup = env.GEMINI_API_KEY_BACKUP;
    const prevPool = env.GEMINI_API_KEYS;
    env.GEMINI_API_KEY = "";
    env.GEMINI_API_KEY_BACKUP = "";
    env.GEMINI_API_KEYS = "";
    resetGeminiKeyPool();
    try {
      const chat = await request(app)
        .post("/api/ai/chat")
        .set("Authorization", `Bearer ${token}`)
        .send({ prompt: "Why is Kelmarsh 3 underperforming?" });
      expect(chat.status).toBe(503);
      expect(chat.body.message).toContain("SOURCE UNAVAILABLE");

      const scenario = await request(app)
        .post("/api/ai/scenario")
        .set("Authorization", `Bearer ${token}`)
        .send({ prompt: "Simulate 10% less wind speed on Kelmarsh 3" });
      expect(scenario.status).toBe(503);
    } finally {
      env.GEMINI_API_KEY = prevPrimary;
      env.GEMINI_API_KEY_BACKUP = prevBackup;
      env.GEMINI_API_KEYS = prevPool;
      resetGeminiKeyPool();
    }
  });

  it("immediately fails over to backup Gemini API key with zero delay when primary quota is exhausted", async () => {
    const { env } = await import("../config/env.js");
    const { getGeminiKeyPoolStatus, resetGeminiKeyPool, withGeminiClient } = await import(
      "../ai/geminiKeyPool.js"
    );
    const prevPrimary = env.GEMINI_API_KEY;
    const prevBackup = env.GEMINI_API_KEY_BACKUP;
    const prevPool = env.GEMINI_API_KEYS;

    env.GEMINI_API_KEY = "test-primary-exhausted-key";
    env.GEMINI_API_KEY_BACKUP = "test-backup-healthy-key";
    env.GEMINI_API_KEYS = "";
    resetGeminiKeyPool();

    const attemptedKeys: string[] = [];
    const mockFactory = (apiKey: string) =>
      ({
        __apiKey: apiKey,
      }) as never;

    try {
      const t0 = Date.now();
      const firstResult = await withGeminiClient(async (client) => {
        const key = (client as unknown as { __apiKey: string }).__apiKey;
        attemptedKeys.push(key);
        if (key === "test-primary-exhausted-key") {
          const err = new Error("Quota exceeded: RESOURCE_EXHAUSTED") as Error & { status: number };
          err.status = 429;
          throw err;
        }
        return "backup-ok";
      }, mockFactory);
      const elapsedMs = Date.now() - t0;

      expect(firstResult).toBe("backup-ok");
      expect(attemptedKeys).toEqual(["test-primary-exhausted-key", "test-backup-healthy-key"]);
      expect(elapsedMs).toBeLessThan(100);

      // Next call should go straight to the backup key without re-hitting exhausted primary
      const secondKeys: string[] = [];
      const secondResult = await withGeminiClient(async (client) => {
        const key = (client as unknown as { __apiKey: string }).__apiKey;
        secondKeys.push(key);
        return "sticky-backup-ok";
      }, mockFactory);

      expect(secondResult).toBe("sticky-backup-ok");
      expect(secondKeys).toEqual(["test-backup-healthy-key"]);

      const poolStatus = getGeminiKeyPoolStatus();
      expect(poolStatus.totalKeys).toBe(2);
      expect(poolStatus.slots[0].status).toBe("EXHAUSTED_COOLDOWN");
      expect(poolStatus.slots[1].status).toBe("READY");
      expect(poolStatus.slots[1].active).toBe(true);

      // Exhaust backup too -> must throw 503 SOURCE UNAVAILABLE
      await expect(
        withGeminiClient(async () => {
          const err = new Error("Quota exceeded") as Error & { status: number };
          err.status = 429;
          throw err;
        }, mockFactory)
      ).rejects.toMatchObject({ statusCode: 503 });
    } finally {
      env.GEMINI_API_KEY = prevPrimary;
      env.GEMINI_API_KEY_BACKUP = prevBackup;
      env.GEMINI_API_KEYS = prevPool;
      resetGeminiKeyPool();
    }
  });

  it("rejects unauthorized tool names and invalid Zod arguments in backend executor", async () => {
    const badTool = await executeAuthorizedTool("run_arbitrary_db_query", {});
    expect(badTool.status).toBe("ERROR");

    const badArgs = await executeAuthorizedTool("get_shap_explanation", {
      windSpeedMs: 999, // invalid > 40 m/s
      windDirectionDeg: 180,
      ambientTempC: 10,
      hour: 12,
      month: 6,
    });
    expect(badArgs.status).toBe("ERROR");

    const weatherEmpty = await executeAuthorizedTool("get_weather_conditions", {});
    expect(weatherEmpty.status).toBe("EMPTY");
  });

  it("explains LightGBM SHAP contributions with gemini-3.5-flash-lite", async () => {
    const res = await request(app)
      .post("/api/ai/explain-shap")
      .set("Authorization", `Bearer ${token}`)
      .send({
        inputs: {
          windSpeedMs: 8.5,
          windDirectionDeg: 225,
          ambientTempC: 10,
          hubHeightM: 78.5,
          hour: 12,
          month: 6,
        },
        predictedPowerKw: 1206.7,
        theoreticalPowerKw: 624.9,
        baseValueKw: 563.0,
        contributions: [
          { feature: "wind_speed_ms", feature_value: 8.5, shap_value_kw: 618.4 },
          { feature: "wind_speed_roll_mean_3", feature_value: 8.5, shap_value_kw: 26.2 },
          { feature: "ambient_temp_c", feature_value: 10, shap_value_kw: -3.1 },
        ],
      });

    expect(res.status).toBe(200);
    expect(res.body.modelId).toBe("gemini-3.5-flash-lite");
    expect(typeof res.body.explanation.summary).toBe("string");
    expect(res.body.explanation.summary.length).toBeGreaterThan(20);
    expect(Array.isArray(res.body.explanation.keyDrivers)).toBe(true);
    expect(typeof res.body.explanation.theoreticalComparison).toBe("string");
  });

  it("extracts grounded statistics, correlations, and empty states without fabrication", async () => {
    const { buildStructuredAnalyticsBundle } = await import("../ai/analyticsExtractor.js");

    const emptyBundle = buildStructuredAnalyticsBundle([]);
    expect(emptyBundle.kpis).toHaveLength(0);
    expect(emptyBundle.fleetComparison).toHaveLength(0);
    expect(emptyBundle.timeSeries).toHaveLength(0);
    expect(emptyBundle.statistics.powerKw).toBeNull();
    expect(emptyBundle.statistics.windPowerCorrelation).toBeNull();

    const bundle = buildStructuredAnalyticsBundle([
      {
        name: "get_power_performance",
        args: { turbineId: "Kelmarsh 3" },
        status: "OK",
        output: {
          items: [
            { timestamp: "2017-06-01T00:00:00Z", wind_speed_ms: 4.0, active_power_clean_kw: 180, expected_power_kw: 190, residual_kw: -10 },
            { timestamp: "2017-06-01T00:10:00Z", wind_speed_ms: 6.0, active_power_clean_kw: 520, expected_power_kw: 510, residual_kw: 10 },
            { timestamp: "2017-06-01T00:20:00Z", wind_speed_ms: 8.0, active_power_clean_kw: 1050, expected_power_kw: 1040, residual_kw: 10 },
            { timestamp: "2017-06-01T00:30:00Z", wind_speed_ms: 10.0, active_power_clean_kw: 1650, expected_power_kw: 1660, residual_kw: -10 },
          ],
        },
      },
    ]);

    expect(bundle.timeSeries).toHaveLength(4);
    expect(bundle.statistics.powerKw?.n).toBe(4);
    expect(bundle.statistics.windPowerCorrelation?.pearsonR).toBeGreaterThan(0.95);
    expect(bundle.statistics.predictionError?.mae).toBe(10);
    expect(bundle.statistics.predictionError?.rmse).toBe(10);
  });
});
