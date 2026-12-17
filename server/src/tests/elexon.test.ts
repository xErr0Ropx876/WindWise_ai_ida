import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { ElexonAdapter } from "../adapters/elexon.adapter.js";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { ElexonEnergyRecordModel, ensureAllIndexes } from "../models/index.js";
import { syncElexonGeneration } from "../services/elexon.service.js";
import { SourceClassification } from "../types/sourceTypes.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_elexon_test";
const app = createApp();

describe("Elexon BMRS Regional Energy Integration", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Elexon Tester",
      email: "elexon@windwise.test",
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

  it("rejects empty and malformed Elexon responses without fabricating records", async () => {
    const adapter = new ElexonAdapter();
    expect(adapter.validateResponse([], "current").ok).toBe(false);
    expect(adapter.validateResponse([{ foo: "bar" }], "current").ok).toBe(false);
    expect(adapter.validateResponse([], "summary").ok).toBe(false);

    const unreachable = new ElexonAdapter("http://127.0.0.1:59999/bmrs/api/v1");
    const status = await unreachable.getSourceStatus();
    expect(status.connectionStatus).toBe("UNAVAILABLE");
  });

  it("retrieves live Elexon current & historical data, persists to MongoDB, and prevents duplicates", async () => {
    const firstSync = await syncElexonGeneration();
    expect(firstSync.status).toBe("SUCCESS");
    expect(firstSync.currentSnapshotInserted).toBeGreaterThan(0);
    expect(firstSync.historicalInserted).toBeGreaterThan(0);
    expect(firstSync.latestObservationAt).toBeTruthy();

    // Second immediate sync with identical snapshot should insert 0 duplicate historical/current rows
    const secondSync = await syncElexonGeneration();
    expect(secondSync.status).toBe("SUCCESS");
    expect(secondSync.historicalInserted).toBe(0);
    expect(secondSync.historicalDuplicatesSkipped).toBeGreaterThan(0);

    const storedWind = await ElexonEnergyRecordModel.findOne({
      recordKind: "CURRENT_SNAPSHOT",
      fuelType: "WIND",
    }).lean();
    expect(storedWind).toBeTruthy();
    expect(storedWind?.provider).toBe("Elexon BMRS");
    expect(storedWind?.sourceType).toBe(SourceClassification.REGIONAL_ENERGY);
    expect(typeof storedWind?.currentUsage).toBe("number");
    expect(typeof storedWind?.currentPercentage).toBe("number");
  }, 25000);

  it("serves all Elexon Express API routes with real retrieved data", async () => {
    const current = await request(app)
      .get("/api/energy/elexon/current")
      .set("Authorization", `Bearer ${token}`);
    expect(current.status).toBe(200);
    expect(current.body.provider).toBe("Elexon BMRS");
    expect(current.body.sourceType).toBe("REGIONAL_ENERGY");
    expect(current.body.records.length).toBeGreaterThan(0);

    const wind = await request(app)
      .get("/api/energy/elexon/wind")
      .set("Authorization", `Bearer ${token}`);
    expect(wind.status).toBe(200);
    expect(wind.body.currentWind.fuelType).toBe("WIND");
    expect(wind.body.historyCount).toBeGreaterThan(0);

    const history = await request(app)
      .get("/api/energy/elexon/history?fuelType=WIND")
      .set("Authorization", `Bearer ${token}`);
    expect(history.status).toBe(200);
    expect(history.body.count).toBeGreaterThan(0);

    const status = await request(app)
      .get("/api/energy/elexon/status")
      .set("Authorization", `Bearer ${token}`);
    expect(status.status).toBe(200);
    expect(status.body.available).toBe(true);

    const comp = await request(app)
      .get("/api/energy/elexon/fuel-comparison")
      .set("Authorization", `Bearer ${token}`);
    expect(comp.status).toBe(200);
    expect(comp.body.fuels.some((f: { fuelType: string }) => f.fuelType === "WIND")).toBe(true);
  });
});
