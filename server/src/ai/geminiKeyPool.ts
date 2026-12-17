import { GoogleGenAI } from "@google/genai";
import crypto from "crypto";
import { env } from "../config/env.js";
import { HttpError } from "../middleware/errorHandler.js";
import { SYSTEM_MESSAGES } from "../types/sourceTypes.js";
import { logger } from "../utils/logger.js";

const QUOTA_COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes cooldown for exhausted quota/rate-limit keys
const INVALID_KEY_COOLDOWN_MS = 60 * 60 * 1000; // 60 minutes cooldown for invalid/expired keys

interface KeyHealthEntry {
  exhaustedUntil: number;
  reason?: string;
}

const keyHealthMap = new Map<string, KeyHealthEntry>();
let activeKeyDigest: string | null = null;

function digestKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 12);
}

function maskKey(key: string): string {
  if (key.length <= 10) return "***";
  return `${key.slice(0, 4)}...${key.slice(-4)}`;
}

export function getConfiguredGeminiKeys(): string[] {
  const candidates = [
    env.GEMINI_API_KEY,
    env.GEMINI_API_KEY_BACKUP,
    ...env.GEMINI_API_KEYS.split(","),
  ]
    .map((k) => k.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const key of candidates) {
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(key);
    }
  }
  return unique;
}

export function resetGeminiKeyPool(): void {
  keyHealthMap.clear();
  activeKeyDigest = null;
}

export function getGeminiKeyPoolStatus() {
  const keys = getConfiguredGeminiKeys();
  const now = Date.now();
  return {
    totalKeys: keys.length,
    slots: keys.map((key, index) => {
      const digest = digestKey(key);
      const entry = keyHealthMap.get(digest);
      const inCooldown = Boolean(entry && entry.exhaustedUntil > now);
      return {
        slot: index + 1,
        maskedKey: maskKey(key),
        active: activeKeyDigest === digest || (activeKeyDigest === null && index === 0),
        status: inCooldown ? "EXHAUSTED_COOLDOWN" : "READY",
        cooldownUntil: inCooldown ? new Date(entry!.exhaustedUntil).toISOString() : null,
        lastReason: entry?.reason ?? null,
      };
    }),
  };
}

export function isGeminiKeyExhaustionError(err: unknown): {
  rotatable: boolean;
  cooldownMs: number;
  reason: string;
} {
  if (!err || typeof err !== "object") {
    return { rotatable: false, cooldownMs: 0, reason: "" };
  }

  const anyErr = err as {
    status?: number;
    statusCode?: number;
    code?: number | string;
    message?: string;
    error?: { code?: number; status?: string; message?: string };
  };

  const httpStatus = anyErr.status ?? anyErr.statusCode ?? anyErr.error?.code;
  const errCodeStr = String(anyErr.code ?? anyErr.error?.status ?? "").toUpperCase();
  const msg = `${anyErr.message ?? ""} ${anyErr.error?.message ?? ""}`;
  const msgLower = msg.toLowerCase();

  if (
    httpStatus === 429 ||
    errCodeStr === "RESOURCE_EXHAUSTED" ||
    msgLower.includes("resource_exhausted") ||
    msgLower.includes("quota") ||
    msgLower.includes("rate limit") ||
    msgLower.includes("too many requests") ||
    msgLower.includes("exhausted")
  ) {
    return {
      rotatable: true,
      cooldownMs: QUOTA_COOLDOWN_MS,
      reason: `Quota/rate limit (${(httpStatus ?? errCodeStr) || "429"})`,
    };
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    msgLower.includes("api_key_invalid") ||
    msgLower.includes("api key not valid") ||
    msgLower.includes("api key expired") ||
    msgLower.includes("billing")
  ) {
    return {
      rotatable: true,
      cooldownMs: INVALID_KEY_COOLDOWN_MS,
      reason: `Auth/billing rejection (${httpStatus ?? "403"})`,
    };
  }

  return { rotatable: false, cooldownMs: 0, reason: "" };
}

export async function withGeminiClient<T>(
  operation: (ai: GoogleGenAI) => Promise<T>,
  clientFactory: (apiKey: string) => GoogleGenAI = (apiKey) => new GoogleGenAI({ apiKey })
): Promise<T> {
  const keys = getConfiguredGeminiKeys();
  if (keys.length === 0) {
    throw new HttpError(
      503,
      "SOURCE_UNAVAILABLE",
      `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: GEMINI_API_KEY is not configured on the server.`
    );
  }

  const now = Date.now();

  // Order keys starting from the currently sticky active key so exhausted keys are skipped immediately
  const activeIdx = activeKeyDigest
    ? Math.max(
        0,
        keys.findIndex((k) => digestKey(k) === activeKeyDigest)
      )
    : 0;

  const rotatedKeys = [...keys.slice(activeIdx), ...keys.slice(0, activeIdx)];
  const readyKeys = rotatedKeys.filter((k) => {
    const entry = keyHealthMap.get(digestKey(k));
    return !entry || entry.exhaustedUntil <= now;
  });

  if (readyKeys.length === 0) {
    throw new HttpError(
      503,
      "SOURCE_UNAVAILABLE",
      `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: All configured Gemini API keys (${keys.length}) are currently exhausted.`
    );
  }

  let lastError: unknown;
  for (let i = 0; i < readyKeys.length; i++) {
    const key = readyKeys[i];
    const digest = digestKey(key);
    const slotNum = keys.indexOf(key) + 1;
    const client = clientFactory(key);

    try {
      const result = await operation(client);
      activeKeyDigest = digest;
      keyHealthMap.delete(digest);
      return result;
    } catch (err) {
      lastError = err;
      const check = isGeminiKeyExhaustionError(err);
      if (!check.rotatable) {
        throw err;
      }

      keyHealthMap.set(digest, {
        exhaustedUntil: Date.now() + check.cooldownMs,
        reason: check.reason,
      });

      const nextKey = readyKeys[i + 1];
      if (nextKey) {
        const nextSlot = keys.indexOf(nextKey) + 1;
        activeKeyDigest = digestKey(nextKey);
        logger.warn(
          {
            failedSlot: slotNum,
            nextSlot,
            failedMaskedKey: maskKey(key),
            reason: check.reason,
          },
          "Gemini API key exhausted/rejected; immediately failing over to backup key with 0ms delay"
        );
        // Zero delay: loop immediately continues to nextKey
      }
    }
  }

  throw new HttpError(
    503,
    "SOURCE_UNAVAILABLE",
    `${SYSTEM_MESSAGES.SOURCE_UNAVAILABLE}: All configured Gemini API keys (${keys.length}) failed due to quota or authentication errors.`,
    { cause: lastError instanceof Error ? lastError.message : String(lastError) }
  );
}
