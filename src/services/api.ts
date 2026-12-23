/**
 * Central API Client for ZepGO
 * Connects to FastAPI backend (via VITE_API_BASE_URL / VITE_API_URL in production,
 * or same-origin /api when unified on Vercel) with cold-start retry, explicit timeout,
 * validation error extraction, and structured offline/fallback reporting.
 */

const rawBaseUrl =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8000' : '');

const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');
const DEFAULT_TIMEOUT_MS = 15000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);
const AUTH_TOKEN_KEY = 'zepgo_auth_token';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage quota failures
  }
}

export interface ApiResponse<T> {
  data: T | null;
  isLive: boolean;
  error?: string;
  isTimeout?: boolean;
  statusCode?: number;
}

async function singleFetch<T>(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<ApiResponse<T>> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const token = getAuthToken();
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detailMessage = `HTTP ${response.status}: ${response.statusText}`;
      try {
        const errBody = await response.json();
        if (typeof errBody?.detail === 'string') {
          detailMessage = errBody.detail;
        } else if (Array.isArray(errBody?.detail) && errBody.detail.length > 0) {
          detailMessage = errBody.detail
            .map((item: { msg?: string; loc?: unknown[] }) => item.msg || JSON.stringify(item))
            .join('; ');
        }
      } catch {
        // Keep status text fallback when response body is not JSON
      }
      return {
        data: null,
        isLive: false,
        statusCode: response.status,
        error: detailMessage,
      };
    }

    const data = (await response.json()) as T;
    return { data, isLive: true, statusCode: response.status };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const message = isAbort
      ? `Backend timed out after ${Math.round(timeoutMs / 1000)}s (server may be waking from cold start)`
      : err instanceof Error
      ? err.message
      : 'Network connectivity issue';
    return {
      data: null,
      isLive: false,
      isTimeout: isAbort,
      error: message,
    };
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<ApiResponse<T>> {
  const url = `${API_BASE_URL}${endpoint}`;
  const firstAttempt = await singleFetch<T>(url, options, timeoutMs);

  if (firstAttempt.isLive) {
    return firstAttempt;
  }

  // Retry once cleanly for cold-start wakeups (timeouts or 502/503/504 gateway sleep)
  const shouldRetry =
    Boolean(firstAttempt.isTimeout) ||
    (typeof firstAttempt.statusCode === 'number' && RETRYABLE_STATUSES.has(firstAttempt.statusCode));

  if (shouldRetry) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const retryAttempt = await singleFetch<T>(url, options, timeoutMs);
    if (retryAttempt.isLive) {
      return retryAttempt;
    }
    console.warn(`[ZepGO API Client] Fallback after cold-start retry for ${endpoint}:`, retryAttempt.error);
    return retryAttempt;
  }

  console.warn(`[ZepGO API Client] Fallback for ${endpoint}:`, firstAttempt.error);
  return firstAttempt;
}
