/**
 * Typed REST & SSE client for the FastAPI /api/v1 backend.
 */

export const API_BASE_URL =
  ((import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '')) ||
  'http://127.0.0.1:8000/api/v1';

export class ApiClientError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const errObj = payload?.error;
    throw new ApiClientError(
      errObj?.code ?? `HTTP_${response.status}`,
      errObj?.message ?? `Backend request failed (HTTP ${response.status})`,
      response.status,
    );
  }
  return payload as T;
}

export interface BackendHealthStatus {
  online: boolean;
  databaseMode?: string;
  supabaseConfigured?: boolean;
}

export async function checkBackendHealth(): Promise<BackendHealthStatus> {
  try {
    const ready = await request<{
      ready: boolean;
      database_mode: string;
      supabase_configured: boolean;
    }>('/health/ready');
    return {
      online: ready.ready,
      databaseMode: ready.database_mode,
      supabaseConfigured: ready.supabase_configured,
    };
  } catch {
    return { online: false };
  }
}

const _GET_CACHE = new Map<string, { expiresAt: number; data: unknown }>();
const _GET_CACHE_TTL_MS = 15_000;

export function clearApiCache() {
  _GET_CACHE.clear();
}

export const apiClient = {
  get: async <T>(path: string, token: string | null): Promise<T> => {
    const cacheKey = `${token ? token.slice(-12) : 'anon'}:${path}`;
    const hit = _GET_CACHE.get(cacheKey);
    if (hit && hit.expiresAt > Date.now() && !path.includes('/health')) {
      return hit.data as T;
    }
    const data = await request<T>(path, { method: 'GET', token });
    if (!path.includes('/health')) {
      _GET_CACHE.set(cacheKey, { expiresAt: Date.now() + _GET_CACHE_TTL_MS, data });
    }
    return data;
  },
  post: async <T>(path: string, body: unknown, token: string | null): Promise<T> => {
    _GET_CACHE.clear();
    return request<T>(path, {
      method: 'POST',
      token,
      body: body instanceof FormData ? body : JSON.stringify(body),
    });
  },
  patch: async <T>(path: string, body: unknown, token: string | null): Promise<T> => {
    _GET_CACHE.clear();
    return request<T>(path, { method: 'PATCH', token, body: JSON.stringify(body) });
  },
  put: async <T>(path: string, body: unknown, token: string | null): Promise<T> => {
    _GET_CACHE.clear();
    return request<T>(path, { method: 'PUT', token, body: JSON.stringify(body) });
  },
  del: async <T = void>(path: string, token: string | null): Promise<T> => {
    _GET_CACHE.clear();
    return request<T>(path, { method: 'DELETE', token });
  },

  async downloadBlob(path: string, token: string | null): Promise<Blob> {
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(`${API_BASE_URL}${path}`, { method: 'GET', headers });
    if (!res.ok) {
      throw new ApiClientError(`HTTP_${res.status}`, 'Export download failed.', res.status);
    }
    return res.blob();
  },

  async streamChat(
    body: {
      conversation_id: string;
      prompt: string;
      provider_id?: string;
      model_id?: string;
      temperature?: number;
      max_output_tokens?: number;
      system_instructions?: string;
    },
    token: string | null,
    onDelta: (chunk: string) => void,
  ): Promise<void> {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(`${API_BASE_URL}/chat/stream`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    if (!res.ok || !res.body) {
      const payload = await res.json().catch(() => null);
      throw new ApiClientError(
        payload?.error?.code ?? `HTTP_${res.status}`,
        payload?.error?.message ?? 'Streaming request failed.',
        res.status,
      );
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        const evt = JSON.parse(raw) as { delta?: string; error?: string };
        if (evt.error) throw new Error(evt.error);
        if (evt.delta) onDelta(evt.delta);
      }
    }
  },
};
