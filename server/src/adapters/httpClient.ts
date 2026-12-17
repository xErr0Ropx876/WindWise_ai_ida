export class AdapterHttpError extends Error {
  httpStatus?: number;
  retryAfterSeconds?: number;
  isRateLimited: boolean;

  constructor(
    message: string,
    opts?: { httpStatus?: number; retryAfterSeconds?: number; isRateLimited?: boolean }
  ) {
    super(message);
    this.httpStatus = opts?.httpStatus;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
    this.isRateLimited = Boolean(opts?.isRateLimited);
  }
}

export interface ResilientFetchOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  headers?: Record<string, string>;
}

export async function fetchWithBackoff(
  url: string,
  options: ResilientFetchOptions = {}
): Promise<{ response: globalThis.Response; responseTimeMs: number }> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 400;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: options.headers,
        signal: controller.signal,
      });
      const responseTimeMs = Date.now() - start;
      clearTimeout(timer);

      if (response.status === 429) {
        const retryAfter = Number(response.headers.get("Retry-After")) || 1;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, Math.min(retryAfter * 1000, 3000)));
          continue;
        }
        throw new AdapterHttpError("API rate limit exceeded (HTTP 429)", {
          httpStatus: 429,
          retryAfterSeconds: retryAfter,
          isRateLimited: true,
        });
      }

      if (response.status >= 500 && attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
        continue;
      }

      if (!response.ok) {
        const text = await response.text().catch(() => "");
        throw new AdapterHttpError(
          `HTTP ${response.status} from ${new URL(url).hostname}: ${text.slice(0, 180)}`,
          { httpStatus: response.status }
        );
      }

      return { response, responseTimeMs };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (err instanceof AdapterHttpError && err.httpStatus && err.httpStatus < 500 && err.httpStatus !== 429) {
        throw err;
      }
      if (attempt < maxRetries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
        continue;
      }
    }
  }

  if (lastError instanceof AdapterHttpError) {
    throw lastError;
  }
  throw new AdapterHttpError(
    lastError instanceof Error ? lastError.message : "Network request failed"
  );
}
