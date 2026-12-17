import pino from "pino";

export const logger = pino({
  level: process.env.LOG_LEVEL || "info",
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers['x-ml-service-key']",
      "password",
      "passwordHash",
      "apiKey",
      "token",
      "geminiApiKey",
      "securityToken",
    ],
    censor: "[REDACTED]",
  },
});
