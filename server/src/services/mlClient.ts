import { env } from "../config/env.js";
import { HttpError } from "../middleware/errorHandler.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";

async function mlRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const baseUrl = env.ML_SERVICE_URL.replace(/\/$/, "");
  const effectiveTimeoutMs = Math.max(env.ML_SERVICE_TIMEOUT_MS, 45000);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (env.ML_SERVICE_API_KEY) {
    headers["X-ML-Service-Key"] = env.ML_SERVICE_API_KEY;
  }

  let response: globalThis.Response | undefined;
  let lastErr: unknown;

  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), effectiveTimeoutMs);
    try {
      const candidate = await fetch(`${baseUrl}${path}`, {
        ...init,
        headers,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (attempt === 0 && (candidate.status === 502 || candidate.status === 503 || candidate.status === 504)) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      response = candidate;
      break;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
    }
  }

  if (!response) {
    throw new HttpError(
      503,
      "INFERENCE_SERVICE_UNAVAILABLE",
      SYSTEM_MESSAGES.INFERENCE_SERVICE_UNAVAILABLE,
      { cause: lastErr instanceof Error ? lastErr.message : "Connection failed" }
    );
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 422 && body?.detail) {
      throw new HttpError(
        422,
        body.detail.error_code || "MODEL_INPUT_INCOMPATIBLE",
        body.detail.message || SYSTEM_MESSAGES.MODEL_INPUT_INCOMPATIBLE,
        body.detail.compatibility
      );
    }
    throw new HttpError(
      response.status >= 500 ? 503 : response.status,
      "ML_SERVICE_ERROR",
      body?.detail?.message || body?.detail || SYSTEM_MESSAGES.INFERENCE_SERVICE_UNAVAILABLE,
      body
    );
  }

  return body as T;
}

export const mlClient = {
  health: () => mlRequest<Record<string, unknown>>("/health"),
  listModels: () => mlRequest<{ count: number; models: Array<Record<string, unknown>> }>("/models"),
  getModel: (modelId: string) => mlRequest<Record<string, unknown>>(`/models/${encodeURIComponent(modelId)}`),
  getEvaluations: () => mlRequest<Record<string, unknown>>("/evaluations"),
  predictBatch: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/predict", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  predictSingle: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/predict/single", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  detectAnomalies: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/anomaly", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  detectTelemetryAnomalies: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/anomaly/telemetry", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  explain: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/explain", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  recommendations: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/recommendations", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  optimize: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/optimize", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getSimulationBaseline: (turbineId: string, timestamp?: string) => {
    const q = new URLSearchParams({ turbine_id: turbineId });
    if (timestamp) q.set("timestamp", timestamp);
    return mlRequest<Record<string, unknown>>(`/simulate/baseline?${q.toString()}`);
  },
  simulateWhatIf: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/simulate/what-if", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getFederatedBaseline: () => mlRequest<Record<string, unknown>>("/federated/baseline"),
  runFederatedExperiment: (payload: unknown) =>
    mlRequest<Record<string, unknown>>("/federated/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  kelmarshSummary: () => mlRequest<Record<string, unknown>>("/historical/kelmarsh/summary"),
  kelmarshReadings: (query: URLSearchParams) =>
    mlRequest<Record<string, unknown>>(`/historical/kelmarsh/readings?${query.toString()}`),
  kelmarshEpisodes: (query: URLSearchParams) =>
    mlRequest<Record<string, unknown>>(`/historical/kelmarsh/episodes?${query.toString()}`),
  kelmarshRecommendations: (query: URLSearchParams) =>
    mlRequest<Record<string, unknown>>(`/historical/kelmarsh/recommendations?${query.toString()}`),
};
