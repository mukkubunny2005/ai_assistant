/**
 * Supabase Auth REST client (GoTrue v1).
 * Uses only public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.
 * Keeps tokens strictly in React memory (never writes API keys or secrets to browser storage).
 */

import { API_BASE_URL } from './apiClient';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '';
const SESSION_STORAGE_KEY = 'ai_ctrl_auth_session_v1';

export const isSupabaseAuthConfigured = Boolean(
  SUPABASE_URL &&
    SUPABASE_ANON_KEY &&
    !SUPABASE_ANON_KEY.includes('your-supabase-anon'),
);

export interface SupabaseSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: {
    id: string;
    email: string;
    fullName?: string;
  };
}

export interface MfaEnrollResult {
  factorId: string;
  totpUri: string;
  secret: string;
}

async function authFetch<T>(path: string, options: RequestInit & { token?: string } = {}): Promise<T> {
  if (!isSupabaseAuthConfigured) {
    throw new Error('Supabase Auth is not configured in frontend/.env (missing VITE_SUPABASE_ANON_KEY).');
  }
  const headers = new Headers(options.headers);
  headers.set('apikey', SUPABASE_ANON_KEY);
  headers.set('Content-Type', 'application/json');
  if (options.token) {
    headers.set('Authorization', `Bearer ${options.token}`);
  }

  const res = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    ...options,
    headers,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      payload?.error_description ||
      payload?.msg ||
      payload?.message ||
      `Supabase Auth error (HTTP ${res.status})`;
    throw new Error(String(msg));
  }
  return payload as T;
}

export async function signInWithPassword(email: string, password: string): Promise<SupabaseSession> {
  const data = await authFetch<{
    access_token: string;
    refresh_token: string;
    expires_at?: number;
    expires_in?: number;
    user: { id: string; email?: string; user_metadata?: { full_name?: string } };
  }>('/token?grant_type=password', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    user: {
      id: data.user.id,
      email: data.user.email ?? email,
      fullName: data.user.user_metadata?.full_name,
    },
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string,
): Promise<SupabaseSession> {
  const res = await fetch(`${API_BASE_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, full_name: fullName }),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      payload?.error?.message ||
      payload?.error_description ||
      payload?.msg ||
      `Account registration failed (HTTP ${res.status})`;
    throw new Error(String(msg));
  }

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? '',
    expiresAt: payload.expires_at ?? Math.floor(Date.now() / 1000) + (payload.expires_in ?? 3600),
    user: {
      id: payload.user.id,
      email: payload.user.email ?? email,
      fullName: payload.user.user_metadata?.full_name ?? fullName,
    },
  };
}

export async function requestPasswordRecovery(email: string): Promise<void> {
  await authFetch('/recover', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export async function enrollTotpMfa(accessToken: string, friendlyName = 'AI Controller TOTP'): Promise<MfaEnrollResult> {
  const data = await authFetch<{
    id: string;
    totp: { uri: string; secret: string };
  }>('/factors', {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify({ factor_type: 'totp', friendly_name: friendlyName }),
  });
  return {
    factorId: data.id,
    totpUri: data.totp.uri,
    secret: data.totp.secret,
  };
}

export async function verifyTotpMfa(
  accessToken: string,
  factorId: string,
  code: string,
): Promise<{ accessToken: string }> {
  const challenge = await authFetch<{ id: string }>(`/factors/${factorId}/challenge`, {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify({}),
  });
  const verified = await authFetch<{ access_token?: string }>(
    `/factors/${factorId}/verify`,
    {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ challenge_id: challenge.id, code }),
    },
  );
  return { accessToken: verified.access_token ?? accessToken };
}

export async function listMfaFactors(accessToken: string): Promise<Array<{ id: string; status: string; friendly_name?: string }>> {
  const data = await authFetch<{ totp?: Array<{ id: string; status: string; friendly_name?: string }> }>('/user', {
    method: 'GET',
    token: accessToken,
  });
  return data.totp ?? [];
}

export async function signOutSession(accessToken: string): Promise<void> {
  if (!isSupabaseAuthConfigured || !accessToken) return;
  await authFetch('/logout', { method: 'POST', token: accessToken }).catch(() => undefined);
}

/** Persist only the short-lived Supabase Auth session (never provider API keys or secrets). */
export function saveAuthSession(session: SupabaseSession): void {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAuthSession(): SupabaseSession | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SupabaseSession>;
    if (!parsed?.accessToken || !parsed?.user?.email) return null;
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken ?? '',
      expiresAt: parsed.expiresAt ?? 0,
      user: {
        id: parsed.user.id ?? '',
        email: parsed.user.email,
        fullName: parsed.user.fullName,
      },
    };
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function refreshAuthSession(refreshToken: string): Promise<SupabaseSession> {
  const data = await authFetch<{
    access_token: string;
    refresh_token?: string;
    expires_at?: number;
    expires_in?: number;
    user: { id: string; email?: string; user_metadata?: { full_name?: string } };
  }>('/token?grant_type=refresh_token', {
    method: 'POST',
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  const next: SupabaseSession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? refreshToken,
    expiresAt: data.expires_at ?? Math.floor(Date.now() / 1000) + (data.expires_in ?? 3600),
    user: {
      id: data.user.id,
      email: data.user.email ?? '',
      fullName: data.user.user_metadata?.full_name,
    },
  };
  saveAuthSession(next);
  return next;
}
