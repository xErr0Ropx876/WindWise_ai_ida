import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import {
  ElexonAdapter,
  IndiaEnergyAtlasAdapter,
  NlrIndiaWindAdapter,
  OpenMeteoAdapter,
  ThingSpeakAdapter,
} from "../adapters/index.js";
import {
  DataSourceModel,
  ensureAllIndexes,
  SensorReadingModel,
  SyncLogModel,
  WeatherReadingModel,
} from "../models/index.js";
import { dataSourceManager } from "../services/dataSourceManager.js";
import { SourceClassification } from "../types/sourceTypes.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase3_test";
const app = createApp();

describe("Phase 3 Data Source Manager & External Adapters", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();

    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase3 Engineer",
      email: "phase3@windwise.test",
      password: "StrongPassword123!",
      role: "engineer",
    });
    token = reg.body.token;
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("validates and rejects malformed adapter payloads without fabricating records", () => {
    const ts = new ThingSpeakAdapter("3596991");
    const badTs = ts.normalize({ feeds: [] } as never);
    expect(badTs.valid).toBe(false);
    expect(badTs.records).toHaveLength(0);

    const om = new OpenMeteoAdapter();
    const badOm = om.normalize({});
    expect(badOm.valid).toBe(false);

    const elexon = new ElexonAdapter();
    const badElexon = elexon.validate({});
    expect(badElexon.ok).toBe(false);
    const parsedElexon = elexon.normalize([
      {
        startTime: "2026-12-01T00:00:00Z",
        settlementPeriod: 1,
        data: [{ fuelType: "WIND", generation: 4250.5 }],
      },
    ]);
    expect(parsedElexon.valid).toBe(true);
    expect(parsedElexon.records[0].generationMw).toBe(4250.5);
    expect(parsedElexon.records[0].sourceType).toBe(SourceClassification.REGIONAL_ENERGY);

    const nlr = new NlrIndiaWindAdapter();
    const csv =
      "SiteID,1\nYear,Month,Day,Hour,Minute,wind speed at 80m (m/s),wind direction at 80m (deg),air temperature at 2m (C)\n2014,1,1,0,0,7.4,210,24.5\n";
    const parsedNlr = nlr.normalize(csv);
    expect(parsedNlr.valid).toBe(true);
    expect(parsedNlr.records[0].windSpeed80mMs).toBe(7.4);

    const iea = new IndiaEnergyAtlasAdapter();
    const parsedIea = iea.normalize({
      data: {
        items: [
          {
            state: "All India",
            demand_mw: 167523,
            timestamp: "2026-12-16T20:09:33+00:00",
            source: "npp_merit_demand",
          },
          {
            state: "Northern",
            demand_mw: null,
            timestamp: "",
          },
        ],
      },
    });
    expect(parsedIea.valid).toBe(true);
    expect(parsedIea.records).toHaveLength(1);
    expect(parsedIea.rejectedCount).toBe(1);
    expect(parsedIea.records[0].demandMw).toBe(167523);
  });

  it("reports UNCONFIGURED and 503 SOURCE UNAVAILABLE for unkeyed gated APIs", async () => {
    const { env } = await import("../config/env.js");
    const prevKey = env.INDIA_ENERGY_ATLAS_API_KEY;
    env.INDIA_ENERGY_ATLAS_API_KEY = "";
    try {
      const iea = new IndiaEnergyAtlasAdapter();
      const auth = await iea.authenticate();
      expect(auth.authenticated).toBe(false);

      const res = await request(app)
        .post("/api/sources/india_energy_atlas/sync")
        .set("Authorization", `Bearer ${token}`)
        .send({});
      expect(res.status).toBe(503);
      expect(res.body.message).toBe("SOURCE UNAVAILABLE");

      const logs = await SyncLogModel.find({ sourceId: "india_energy_atlas" }).lean();
      expect(logs.length).toBeGreaterThanOrEqual(1);
      expect(logs[0].status).toBe("UNAVAILABLE");
    } finally {
      env.INDIA_ENERGY_ATLAS_API_KEY = prevKey;
    }
  });

  it("syncs live ThingSpeak channel 3596991, detects staleness, and prevents duplicates", async () => {
    const first = await dataSourceManager.syncSource("thingspeak_wind_3596991", { limit: 25 });
    expect(["SUCCESS", "PARTIAL"]).toContain(first.status);
    expect(first.recordsFetched).toBeGreaterThan(0);
    expect(first.recordsInserted).toBeGreaterThan(0);
    // Channel latest timestamp is from 2026-11-25, so freshness must accurately be STALE
    expect(first.freshnessStatus).toBe("STALE");
    expect(first.connectionStatus).toBe("STALE");

    const second = await dataSourceManager.syncSource("thingspeak_wind_3596991", { limit: 25 });
    expect(second.recordsInserted).toBe(0);
    expect(second.duplicatesSkipped).toBe(second.recordsFetched);

    const stored = await SensorReadingModel.find({ sourceId: "thingspeak_wind_3596991" }).lean();
    expect(stored.length).toBe(first.recordsInserted);
    expect(stored[0].sourceType).toBe(SourceClassification.SIMULATED_TELEMETRY);
  }, 20000);

  it("syncs real Open-Meteo observations and forecasts for Kelmarsh coordinates", async () => {
    const res = await request(app)
      .post("/api/sources/open_meteo_weather/sync")
      .set("Authorization", `Bearer ${token}`)
      .send({ mode: "latest" });
    expect(res.status).toBe(200);
    expect(res.body.connectionStatus).toBe("CONNECTED");
    expect(res.body.recordsInserted).toBeGreaterThan(0);

    const weatherCount = await WeatherReadingModel.countDocuments({ sourceId: "open_meteo_weather" });
    expect(weatherCount).toBe(res.body.recordsInserted);

    const srcDoc = await DataSourceModel.findOne({ sourceId: "open_meteo_weather" }).lean();
    expect(srcDoc?.connectionStatus).toBe("CONNECTED");
  }, 20000);
});
