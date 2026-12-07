/**
 * Central API Client for ZepGO
 * Connects to FastAPI backend (default port 8000) with explicit timeout,
 * validation error extraction, and structured offline/fallback reporting.
 */

const API_BASE_URL =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:8000';

const DEFAULT_TIMEOUT_MS = 8000;

export interface ApiResponse<T> {
  data: T | null;
  isLive: boolean;
  error?: string;
  isTimeout?: boolean;
  statusCode?: number;
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<ApiResponse<T>> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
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
      ? `Backend request timed out after ${Math.round(timeoutMs / 1000)}s`
      : err instanceof Error
      ? err.message
      : 'Network connectivity issue';
    console.warn(`[ZepGO API Client] Fallback for ${endpoint}:`, message);
    return {
      data: null,
      isLive: false,
      isTimeout: isAbort,
      error: message,
    };
  }
}
