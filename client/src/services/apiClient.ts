const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  errorCode: string;
  details?: unknown;

  constructor(status: number, errorCode: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.details = details;
  }
}

export function getStoredToken(): string | null {
  return localStorage.getItem("windwise_token");
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem("windwise_token", token);
  } else {
    localStorage.removeItem("windwise_token");
  }
}

export async function apiRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error || "REQUEST_FAILED",
      body?.message || `Request failed with HTTP ${res.status}`,
      body?.details || body?.issues
    );
  }
  return body as T;
}
