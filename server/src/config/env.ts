import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/windwise"),
  JWT_SECRET: z
    .string()
    .min(16)
    .default("windwise-dev-only-jwt-secret-change-in-production"),
  JWT_EXPIRES_IN: z.string().default("12h"),
  CLIENT_ORIGINS: z.string().default("http://localhost:5173"),
  ML_SERVICE_URL: z.string().url().default("http://127.0.0.1:8000"),
  ML_SERVICE_API_KEY: z.string().default(""),
  ML_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_API_KEY_BACKUP: z.string().default(""),
  GEMINI_API_KEYS: z.string().default(""),
  GEMINI_MODEL_LITE: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_MODEL_ADVANCED: z.string().default("gemini-3.5-flash"),
  INDIA_ENERGY_ATLAS_API_KEY: z.string().default(""),
  NLR_API_KEY: z.string().default(""),
  ENTSOE_SECURITY_TOKEN: z.string().default(""),
  THINGSPEAK_CHANNEL_ID: z.string().default("3596991"),
  ELEXON_BASE_URL: z.string().url().default("https://data.elexon.co.uk/bmrs/api/v1"),
  ELEXON_SYNC_INTERVAL_MINUTES: z.coerce.number().int().min(1).max(1440).default(5),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  GOOGLE_REDIRECT_URI: z
    .string()
    .url()
    .default("http://localhost:5000/api/auth/google/callback"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error(`Invalid server environment configuration: ${parsed.error.message}`);
}

export const env = {
  ...parsed.data,
  clientOriginsList: parsed.data.CLIENT_ORIGINS.split(",")
    .map((s) => s.trim())
    .filter(Boolean),
};
