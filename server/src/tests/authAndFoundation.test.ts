import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { ensureAllIndexes, UserModel } from "../models/index.js";

const TEST_DB_URI = "mongodb://127.0.0.1:27017/windwise_phase2_test";
const app = createApp();

describe("WindWise Phase 2 Foundation API", () => {
  let token = "";

  beforeAll(async () => {
    await connectDatabase(TEST_DB_URI);
    await ensureAllIndexes();
    await UserModel.deleteMany({});
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });

  it("reports health and requires auth on protected routes", async () => {
    const health = await request(app).get("/api/health");
    expect(health.status).toBe(200);
    expect(health.body.databaseConnected).toBe(true);

    const unauth = await request(app).get("/api/dashboard/summary");
    expect(unauth.status).toBe(401);
  });

  it("registers, logs in, and returns authenticated profile without seeding fake operational data", async () => {
    const reg = await request(app).post("/api/auth/register").send({
      name: "Test Engineer",
      email: "engineer@windwise.test",
      password: "StrongPassword123!",
      organization: "WindWise Research",
      role: "engineer",
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.email).toBe("engineer@windwise.test");

    const login = await request(app).post("/api/auth/login").send({
      email: "engineer@windwise.test",
      password: "StrongPassword123!",
    });
    expect(login.status).toBe(200);
    token = login.body.token;

    const me = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    expect(me.body.role).toBe("engineer");
  });

  it("enforces zero-fake-data empty states on unpopulated collections", async () => {
    const summary = await request(app)
      .get("/api/dashboard/summary")
      .set("Authorization", `Bearer ${token}`);
    expect(summary.status).toBe(200);
    expect(summary.body.registeredOperational.farmsCount).toBe(0);
    expect(summary.body.registeredOperational.turbinesCount).toBe(0);
    expect(summary.body.registeredOperational.statusMessage).toBe("NO DATA AVAILABLE");

    const sources = await request(app)
      .get("/api/sources")
      .set("Authorization", `Bearer ${token}`);
    expect(sources.status).toBe(200);
    expect(sources.body.count).toBe(5);
    expect(sources.body.sources.every((s: { latestObservationAt?: unknown }) => !s.latestObservationAt)).toBe(true);

    const telemetry = await request(app)
      .get("/api/analytics/telemetry")
      .set("Authorization", `Bearer ${token}`);
    expect(telemetry.status).toBe(200);
    expect(telemetry.body.count).toBe(0);
    expect(telemetry.body.statusMessage).toBe("NO DATA AVAILABLE");
  });

  it("enforces RBAC on viewer role for write/inference actions", async () => {
    const regViewer = await request(app).post("/api/auth/register").send({
      name: "Read Viewer",
      email: "viewer@windwise.test",
      password: "StrongPassword123!",
      role: "viewer",
    });
    expect(regViewer.status).toBe(201);

    const forbidden = await request(app)
      .post("/api/maintenance/investigations")
      .set("Authorization", `Bearer ${regViewer.body.token}`)
      .send({ turbineId: "Kelmarsh 1", notes: "Check yaw" });
    expect(forbidden.status).toBe(403);
  });

  it("supports Google OAuth provider check, signed CSRF state redirect, and code-to-JWT callback", async () => {
    const { env } = await import("../config/env.js");
    const prevId = env.GOOGLE_CLIENT_ID;
    const prevSecret = env.GOOGLE_CLIENT_SECRET;
    env.GOOGLE_CLIENT_ID = "test-google-client-id.apps.googleusercontent.com";
    env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";

    try {
      const providers = await request(app).get("/api/auth/providers");
      expect(providers.status).toBe(200);
      expect(providers.body.googleEnabled).toBe(true);

      const startRes = await request(app)
        .get("/api/auth/google?origin=http://localhost:5173")
        .redirects(0);
      expect(startRes.status).toBe(302);
      const authLocation = new URL(startRes.headers.location);
      expect(authLocation.origin).toBe("https://accounts.google.com");
      expect(authLocation.searchParams.get("client_id")).toBe(env.GOOGLE_CLIENT_ID);
      expect(authLocation.searchParams.get("redirect_uri")).toBe(env.GOOGLE_REDIRECT_URI);
      const state = authLocation.searchParams.get("state");
      expect(state).toBeTruthy();

      // Reject forged state CSRF
      const badStateRes = await request(app)
        .get("/api/auth/google/callback?code=fake&state=tampered")
        .redirects(0);
      expect(badStateRes.status).toBe(302);
      expect(badStateRes.headers.location).toContain("error=");

      // Mock Google token & userinfo exchange cleanly in unit test
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "mock-access-token" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url.includes("openidconnect.googleapis.com/v1/userinfo")) {
          return new Response(
            JSON.stringify({
              sub: "google-sub-12345",
              email: "oauth.engineer@windwise.test",
              email_verified: true,
              name: "OAuth Engineer",
              picture: "https://example.com/avatar.png",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      });

      try {
        const cbRes = await request(app)
          .get(`/api/auth/google/callback?code=valid-code&state=${encodeURIComponent(state!)}`)
          .redirects(0);
        expect(cbRes.status).toBe(302);
        const redirectTarget = new URL(cbRes.headers.location);
        expect(redirectTarget.origin).toBe("http://localhost:5173");
        expect(redirectTarget.pathname).toBe("/auth/google/callback");
        const hashToken = new URLSearchParams(redirectTarget.hash.replace(/^#/, "")).get("token");
        expect(hashToken).toBeTruthy();

        const meRes = await request(app)
          .get("/api/auth/me")
          .set("Authorization", `Bearer ${hashToken}`);
        expect(meRes.status).toBe(200);
        expect(meRes.body.email).toBe("oauth.engineer@windwise.test");
        expect(meRes.body.authProvider).toBe("google");

        // Local password login on a Google-only user must fail cleanly with 401 guidance
        const localAttempt = await request(app).post("/api/auth/login").send({
          email: "oauth.engineer@windwise.test",
          password: "AnyPassword123!",
        });
        expect(localAttempt.status).toBe(401);
        expect(localAttempt.body.error).toBe("GOOGLE_AUTH_REQUIRED");
      } finally {
        fetchSpy.mockRestore();
      }
    } finally {
      env.GOOGLE_CLIENT_ID = prevId;
      env.GOOGLE_CLIENT_SECRET = prevSecret;
    }
  });
});
