import { Content, GenerateContentConfig, Part, Type } from "@google/genai";
import crypto from "crypto";
import { AGENT_PROFILES, AgentId } from "../agents/agentConfigs.js";
import { env } from "../config/env.js";
import { HttpError } from "../middleware/errorHandler.js";
import { AiInvestigationModel } from "../models/index.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";
import { logger } from "../utils/logger.js";
import { buildStructuredAnalyticsBundle, RawExecutedToolOutput } from "./analyticsExtractor.js";
import { withGeminiClient } from "./geminiKeyPool.js";
import {
  executeAuthorizedTool,
  ExecutedToolLog,
  TOOL_DECLARATIONS,
} from "./toolRegistry.js";

const ADVANCED_CALL_TIMEOUT_MS = 8000;
const LITE_CALL_TIMEOUT_MS = 25000;
const ADVANCED_DEGRADED_COOLDOWN_MS = 2 * 60 * 1000;

let advancedDegradedUntil = 0;

function isTransientAdvancedDegradation(err: unknown): boolean {
  if (!err || typeof err !== "object" || err instanceof HttpError) return false;
  const anyErr = err as {
    name?: string;
    status?: number;
    statusCode?: number;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };
  const status = anyErr.status ?? anyErr.statusCode ?? anyErr.error?.code;
  const name = String(anyErr.name ?? "");
  const msg = `${anyErr.message ?? ""} ${anyErr.error?.message ?? ""} ${anyErr.error?.status ?? ""}`.toLowerCase();
  return (
    status === 503 ||
    status === 504 ||
    name === "AbortError" ||
    name === "TimeoutError" ||
    msg.includes("aborted") ||
    msg.includes("timeout") ||
    msg.includes("unavailable") ||
    msg.includes("high demand") ||
    msg.includes("deadline")
  );
}

async function invokeLiteWithRetry(
  contents: Content[] | string,
  config?: GenerateContentConfig
) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await withGeminiClient((ai) =>
        ai.models.generateContent({
          model: env.GEMINI_MODEL_LITE,
          contents,
          config: {
            ...config,
            abortSignal: AbortSignal.timeout(LITE_CALL_TIMEOUT_MS),
          },
        })
      );
      return { response, usedModelId: env.GEMINI_MODEL_LITE };
    } catch (err) {
      if (attempt === 0 && isTransientAdvancedDegradation(err)) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
      if (isTransientAdvancedDegradation(err)) {
        throw new HttpError(
          503,
          "SOURCE_UNAVAILABLE",
          `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: Gemini model '${env.GEMINI_MODEL_LITE}' is temporarily experiencing high demand (HTTP 503 / timeout). Please retry shortly.`
        );
      }
      throw err;
    }
  }
  throw new HttpError(503, "SOURCE_UNAVAILABLE", `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: Gemini call failed.`);
}

async function generateWithTimeoutAndFallback(params: {
  preferredModel: string;
  contents: Content[] | string;
  config?: GenerateContentConfig;
  timeoutMs?: number;
}) {
  const now = Date.now();
  const canFallback = params.preferredModel !== env.GEMINI_MODEL_LITE;
  const useModel =
    canFallback && now < advancedDegradedUntil
      ? env.GEMINI_MODEL_LITE
      : params.preferredModel;

  if (useModel === env.GEMINI_MODEL_LITE) {
    return invokeLiteWithRetry(params.contents, params.config);
  }

  const firstTimeout = params.timeoutMs ?? ADVANCED_CALL_TIMEOUT_MS;
  try {
    const response = await withGeminiClient((ai) =>
      ai.models.generateContent({
        model: useModel,
        contents: params.contents,
        config: {
          ...params.config,
          abortSignal: AbortSignal.timeout(firstTimeout),
        },
      })
    );
    return { response, usedModelId: useModel };
  } catch (err) {
    if (isTransientAdvancedDegradation(err)) {
      advancedDegradedUntil = Date.now() + ADVANCED_DEGRADED_COOLDOWN_MS;
      logger.warn(
        {
          failedModel: useModel,
          fallbackModel: env.GEMINI_MODEL_LITE,
          reason: err instanceof Error ? err.message : String(err),
        },
        "Advanced Gemini model timed out or overloaded (503); falling back immediately to Flash-Lite"
      );
      return invokeLiteWithRetry(params.contents, params.config);
    }
    throw err;
  }
}

function heuristicAgentRoute(prompt: string): AgentId | null {
  const p = prompt.toLowerCase();
  if (/(milp|maintenance|inspect|priorit|recommendation|knapsack)/.test(p)) {
    return "maintenance_planning";
  }
  if (/(elexon|bmrs|great britain|regional generation|grid mix|energy atlas)/.test(p)) {
    return "energy_intelligence";
  }
  if (/(open-meteo|weather|wind shear|forecast|ambient temp|pressure)/.test(p)) {
    return "weather_intelligence";
  }
  if (/(model comparison|benchmark|rmse|mae|r2|wape|feature importance)/.test(p)) {
    return "research_assistant";
  }
  if (/(anomal|fault|curtailment|episode|outlier)/.test(p) && !/(underperform|compare|fleet|correlat)/.test(p)) {
    return "anomaly_investigation";
  }
  if (/(kelmarsh|underperform|compare|turbine|power curve|correlat|residual|trend|predict)/.test(p)) {
    return "turbine_performance";
  }
  return null;
}

export async function routeAgentIntent(prompt: string): Promise<AgentId> {
  const fast = heuristicAgentRoute(prompt);
  if (fast) return fast;

  const { response } = await generateWithTimeoutAndFallback({
    preferredModel: env.GEMINI_MODEL_LITE,
    contents: `Classify this wind farm operations query into one specialized agent id:\n"${prompt}"`,
    config: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          agentId: {
            type: Type.STRING,
            enum: Object.keys(AGENT_PROFILES),
          },
        },
        required: ["agentId"],
      },
    },
  });

  const rawText = response.text ?? "{}";
  const parsed = JSON.parse(rawText) as { agentId?: AgentId };
  return parsed.agentId && parsed.agentId in AGENT_PROFILES
    ? parsed.agentId
    : "turbine_performance";
}

export async function runAgentConversation(params: {
  prompt: string;
  agentType?: AgentId;
  forceAdvanced?: boolean;
}) {
  const resolvedAgent: AgentId = params.agentType ?? (await routeAgentIntent(params.prompt));
  const profile = AGENT_PROFILES[resolvedAgent];
  const preferredModelId =
    params.forceAdvanced || profile.useAdvancedModel
      ? env.GEMINI_MODEL_ADVANCED
      : env.GEMINI_MODEL_LITE;

  const allowedSet = new Set(profile.allowedTools);
  const declarations = TOOL_DECLARATIONS.filter((t) => t.name && allowedSet.has(t.name));

  const contents: Content[] = [{ role: "user", parts: [{ text: params.prompt }] }];
  const toolCallsExecuted: ExecutedToolLog[] = [];
  const rawToolOutputs: RawExecutedToolOutput[] = [];
  const toolCache = new Map<string, { output: unknown; status: "OK" | "EMPTY" | "ERROR" }>();
  let actualModelId = preferredModelId;

  const MAX_ROUNDS = 4;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const allowToolsThisRound = round < MAX_ROUNDS - 1 && declarations.length > 0;
    const { response, usedModelId } = await generateWithTimeoutAndFallback({
      preferredModel: preferredModelId,
      contents,
      config: {
        systemInstruction: profile.systemInstruction,
        temperature: 0.1,
        tools: allowToolsThisRound ? [{ functionDeclarations: declarations }] : undefined,
      },
    });
    actualModelId = usedModelId;

    const candidateContent = response.candidates?.[0]?.content;
    const parts = candidateContent?.parts ?? [];
    const fnCalls = parts.filter((p) => Boolean(p.functionCall));

    if (fnCalls.length === 0) {
      return {
        agentType: resolvedAgent,
        agentName: profile.name,
        modelId: actualModelId,
        query: params.prompt,
        generatedAtUtc: new Date().toISOString(),
        answer: response.text ?? SYSTEM_MESSAGES.NO_DATA_AVAILABLE,
        toolCallsExecuted,
        analytics: buildStructuredAnalyticsBundle(rawToolOutputs),
      };
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const executedResults = await Promise.all(
      fnCalls.map(async (part) => {
        const fc = part.functionCall!;
        const toolName = fc.name ?? "";
        const args = (fc.args ?? {}) as Record<string, unknown>;

        if (!allowedSet.has(toolName)) {
          return {
            toolName,
            args,
            logStatus: "ERROR" as const,
            output: null as unknown,
            responsePart: {
              functionResponse: {
                name: toolName,
                response: { error: `Tool '${toolName}' is not authorized for ${profile.name}.` },
              },
            } as Part,
          };
        }

        const cacheKey = `${toolName}:${JSON.stringify(args)}`;
        let exec = toolCache.get(cacheKey);
        if (!exec) {
          exec = await executeAuthorizedTool(toolName, args);
          toolCache.set(cacheKey, exec);
        }

        return {
          toolName,
          args,
          logStatus: exec.status,
          output: exec.output,
          responsePart: {
            functionResponse: {
              name: toolName,
              response: { result: exec.output },
            },
          } as Part,
        };
      })
    );

    const responseParts: Part[] = [];
    for (const item of executedResults) {
      toolCallsExecuted.push({ name: item.toolName, args: item.args, status: item.logStatus });
      if (item.logStatus !== "ERROR" || item.output !== null) {
        rawToolOutputs.push({
          name: item.toolName,
          args: item.args,
          status: item.logStatus,
          output: item.output,
        });
      } else {
        rawToolOutputs.push({ name: item.toolName, args: item.args, status: "ERROR", output: null });
      }
      responseParts.push(item.responsePart);
    }

    contents.push({ role: "user", parts: responseParts });
  }

  return {
    agentType: resolvedAgent,
    agentName: profile.name,
    modelId: actualModelId,
    query: params.prompt,
    generatedAtUtc: new Date().toISOString(),
    answer: "Investigation stopped after reaching the maximum tool-call depth.",
    toolCallsExecuted,
    analytics: buildStructuredAnalyticsBundle(rawToolOutputs),
  };
}

export async function runStructuredInvestigation(params: {
  prompt: string;
  userId: string;
  agentType?: AgentId;
}) {
  const targetAgent = params.agentType ?? (await routeAgentIntent(params.prompt));
  const baseChat = await runAgentConversation({
    prompt: params.prompt,
    agentType: targetAgent,
    forceAdvanced: true,
  });

  // Structured JSON extraction uses Flash-Lite for sub-second schema formatting without adding heavy latency
  const { response: synthesis } = await generateWithTimeoutAndFallback({
    preferredModel: env.GEMINI_MODEL_LITE,
    contents: `Format the following grounded investigation findings into the exact structured JSON report using plain readable units (no LaTeX $...$ or \\text{} wrappers). Do not add any numbers not present in the findings:\n\n${baseChat.answer}`,
    config: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          observation: { type: Type.STRING },
          actualMeasuredValues: { type: Type.STRING },
          expectedValues: { type: Type.STRING },
          predictionReferences: { type: Type.STRING },
          anomalyEvidence: { type: Type.STRING },
          dataSourceTimestamps: { type: Type.STRING },
          explanation: { type: Type.STRING },
          uncertainty: { type: Type.STRING },
          suggestedInvestigation: { type: Type.STRING },
        },
        required: [
          "observation",
          "actualMeasuredValues",
          "expectedValues",
          "predictionReferences",
          "anomalyEvidence",
          "dataSourceTimestamps",
          "explanation",
          "uncertainty",
          "suggestedInvestigation",
        ],
      },
    },
  });

  const structuredReport = JSON.parse(synthesis.text ?? "{}") as Record<string, unknown>;
  const investigationId = `INV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  await AiInvestigationModel.create({
    investigationId,
    userId: params.userId,
    agentType: baseChat.agentType,
    modelId: baseChat.modelId,
    prompt: params.prompt,
    toolCallsExecuted: baseChat.toolCallsExecuted,
    structuredReport,
  });

  return {
    investigationId,
    agentType: baseChat.agentType,
    agentName: baseChat.agentName,
    modelId: baseChat.modelId,
    query: params.prompt,
    generatedAtUtc: baseChat.generatedAtUtc,
    answer: baseChat.answer,
    toolCallsExecuted: baseChat.toolCallsExecuted,
    structuredReport,
    analytics: baseChat.analytics,
  };
}

export async function extractScenarioParameters(prompt: string) {
  const { response, usedModelId } = await generateWithTimeoutAndFallback({
    preferredModel: env.GEMINI_MODEL_LITE,
    contents: `Extract structured simulation scenario parameters from this user request. Do NOT calculate power outputs. If parameters are unspecified, leave null:\n"${prompt}"`,
    config: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          turbineId: { type: Type.STRING },
          useLatestActualRecord: { type: Type.BOOLEAN },
          baselineTimestamp: { type: Type.STRING },
          windSpeedDeltaPct: { type: Type.NUMBER },
          windDirectionDeltaDeg: { type: Type.NUMBER },
          ambientTempDeltaC: { type: Type.NUMBER },
          yawMisalignmentDeltaDeg: { type: Type.NUMBER },
          summary: { type: Type.STRING },
        },
        required: ["useLatestActualRecord", "summary"],
      },
    },
  });

  const extracted = JSON.parse(response.text ?? "{}") as Record<string, unknown>;
  return {
    modelId: usedModelId,
    extractedParameters: extracted,
    requiresConfirmation: true,
    executionNote:
      "Parameters extracted by Gemini only. Numerical calculations must be confirmed and executed by the Python simulation engine.",
  };
}

export async function analyzeInspectionImageWithGemini(params: {
  imageBuffer: Buffer;
  mimeType: string;
  turbineId: string;
  imageSource: string;
  operatorNotes?: string;
}) {
  const base64Data = params.imageBuffer.toString("base64");

  const promptText = `Analyze this real wind turbine inspection photograph for turbine '${params.turbineId}' (source: '${params.imageSource}').
${params.operatorNotes ? `Technician context: ${params.operatorNotes}\n` : ""}
STRICT ADVISORY RULES:
- Describe ONLY visible surface observations, possible leading-edge erosion or coating wear indicators, and visible surface irregularities.
- NEVER claim confirmed structural failure, internal delamination, or confirmed mechanical blade damage from an unverified photograph.
- Suggest specific visible regions or components for human technician verification.`;

  const { response, usedModelId } = await generateWithTimeoutAndFallback({
    preferredModel: env.GEMINI_MODEL_ADVANCED,
    timeoutMs: 20000,
    contents: [
      {
        role: "user",
        parts: [
          { text: promptText },
          {
            inlineData: {
              mimeType: params.mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    config: {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          inspectionDescription: { type: Type.STRING },
          visibleSurfaceObservations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          possibleErosionIndicators: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          visibleIrregularities: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggestedAreasForHumanReview: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          uncertaintyAndLimitations: { type: Type.STRING },
        },
        required: [
          "inspectionDescription",
          "visibleSurfaceObservations",
          "possibleErosionIndicators",
          "visibleIrregularities",
          "suggestedAreasForHumanReview",
          "uncertaintyAndLimitations",
        ],
      },
    },
  });

  const analysisOutput = JSON.parse(response.text ?? "{}") as Record<string, unknown>;
  return {
    geminiModelId: usedModelId,
    analysisOutput,
  };
}

export async function explainShapAttributionWithGeminiLite(params: {
  inputs: {
    windSpeedMs: number;
    windDirectionDeg: number;
    ambientTempC: number;
    hubHeightM: number;
    hour: number;
    month: number;
  };
  predictedPowerKw: number;
  theoreticalPowerKw: number;
  baseValueKw: number;
  contributions: Array<{
    feature: string;
    feature_value: number;
    shap_value_kw: number;
  }>;
}) {
  const topContribs = params.contributions.slice(0, 8);
  const promptText = `You are explaining exact LightGBM TreeExplainer SHAP values from the WindWise Kelmarsh Senvion MM92 (2,050 kW rated) model.
STRICT GROUNDING RULES:
- Use ONLY the exact numbers provided below. NEVER invent measurements, turbine IDs, faults, or external numbers.
- Clearly explain why the ML expected power differs from the SHAP base value and why it differs from the theoretical cubic curve (e.g., wind speed, rolling persistence, air density/temperature, diurnal/seasonal regime, hub height).

EXACT COMPUTED DATA:
Inputs: wind=${params.inputs.windSpeedMs} m/s, direction=${params.inputs.windDirectionDeg} deg, temp=${params.inputs.ambientTempC} C, hub_height=${params.inputs.hubHeightM} m, hour=${params.inputs.hour}:00 UTC, month=${params.inputs.month}.
ML Expected Power: ${params.predictedPowerKw.toFixed(1)} kW
Theoretical Reference Power: ${params.theoreticalPowerKw.toFixed(1)} kW
SHAP Base Value (dataset mean expectation): ${params.baseValueKw.toFixed(1)} kW
Top SHAP Feature Contributions:
${topContribs
  .map(
    (c) =>
      `- ${c.feature} (val=${Number(c.feature_value).toFixed(3)}): ${
        c.shap_value_kw >= 0 ? "+" : ""
      }${c.shap_value_kw.toFixed(2)} kW`
  )
  .join("\n")}`;

  const response = await withGeminiClient((ai) =>
    ai.models.generateContent({
      model: env.GEMINI_MODEL_LITE,
      contents: promptText,
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            keyDrivers: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            theoreticalComparison: { type: Type.STRING },
            engineeringNote: { type: Type.STRING },
          },
          required: ["summary", "keyDrivers", "theoreticalComparison", "engineeringNote"],
        },
      },
    })
  );

  const explanation = JSON.parse(response.text ?? "{}") as {
    summary: string;
    keyDrivers: string[];
    theoreticalComparison: string;
    engineeringNote: string;
  };

  return {
    modelId: env.GEMINI_MODEL_LITE,
    explanation,
  };
}
