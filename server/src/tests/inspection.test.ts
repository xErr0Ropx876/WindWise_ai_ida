import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import * as orchestrator from "../ai/geminiOrchestrator.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { ensureAllIndexes, InspectionImageModel } from "../models/index.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase8_test";
const app = createApp();

// Minimal valid 1x1 PNG bytes (magic header 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

describe("Phase 8 Multimodal Blade Inspection Assistant", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    const reg = await request(app).post("/api/auth/register").send({
      name: "Phase8 Technician",
      email: "phase8@windwise.test",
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

  it("rejects spoofed non-image files failing magic-byte verification", async () => {
    const fakePng = Buffer.from("not-a-real-png-payload-text");
    const res = await request(app)
      .post("/api/ai/inspect-image")
      .set("Authorization", `Bearer ${token}`)
      .field("turbineId", "Kelmarsh 3")
      .attach("image", fakePng, { filename: "spoofed.png", contentType: "image/png" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("INVALID_IMAGE_SIGNATURE");
  });

  it("returns 503 SOURCE UNAVAILABLE when GEMINI_API_KEY is unconfigured", async () => {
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
      const res = await request(app)
        .post("/api/ai/inspect-image")
        .set("Authorization", `Bearer ${token}`)
        .field("turbineId", "Kelmarsh 3")
        .field("imageSource", "Drone Inspection")
        .attach("image", VALID_PNG_BUFFER, { filename: "blade.png", contentType: "image/png" });

      expect(res.status).toBe(503);
      expect(res.body.message).toContain("SOURCE UNAVAILABLE");
    } finally {
      env.GEMINI_API_KEY = prevPrimary;
      env.GEMINI_API_KEY_BACKUP = prevBackup;
      env.GEMINI_API_KEYS = prevPool;
      resetGeminiKeyPool();
    }
  });

  it("stores inspection analysis with PENDING_REVIEW and supports human confirmation", async () => {
    vi.spyOn(orchestrator, "analyzeInspectionImageWithGemini").mockResolvedValueOnce({
      geminiModelId: "gemini-3.5-flash",
      analysisOutput: {
        inspectionDescription: "Surface coating wear visible near outer leading edge.",
        visibleSurfaceObservations: ["Minor surface discoloration"],
        possibleErosionIndicators: ["Possible leading-edge coating roughness"],
        visibleIrregularities: [],
        suggestedAreasForHumanReview: ["Outer 20% leading edge"],
        uncertaintyAndLimitations: "2D optical photo cannot confirm subsurface delamination.",
      },
    });

    const upload = await request(app)
      .post("/api/ai/inspect-image")
      .set("Authorization", `Bearer ${token}`)
      .field("turbineId", "Kelmarsh 3")
      .field("imageSource", "Drone Inspection")
      .attach("image", VALID_PNG_BUFFER, { filename: "blade.png", contentType: "image/png" });

    expect(upload.status).toBe(201);
    expect(upload.body.humanReviewStatus).toBe("PENDING_REVIEW");
    const inspectionId = upload.body.inspectionId as string;

    const list = await request(app)
      .get("/api/ai/inspections")
      .set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.count).toBe(1);
    expect(list.body.inspections[0].imageDataBase64).toBeUndefined();

    const review = await request(app)
      .patch(`/api/ai/inspections/${inspectionId}/review`)
      .set("Authorization", `Bearer ${token}`)
      .send({ humanReviewStatus: "CONFIRMED", reviewerNotes: "Scheduled rope-access check." });
    expect(review.status).toBe(200);
    expect(review.body.humanReviewStatus).toBe("CONFIRMED");
    expect(await InspectionImageModel.countDocuments()).toBe(1);
  });
});
