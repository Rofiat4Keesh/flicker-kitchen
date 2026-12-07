'use client';
import { BASE_PATH } from '@/lib/config';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string; fieldErrors?: Record<string, string[]> };

/** Calls the Admin API (fetch does not add the /admin basePath automatically). */
export async function api<T = unknown>(path: string, init: { method?: string; json?: unknown; form?: FormData } = {}): Promise<ApiResult<T>> {
  try {
    const res = await fetch(`${BASE_PATH}/api${path}`, {
      method: init.method ?? (init.json !== undefined || init.form ? 'POST' : 'GET'),
      headers: init.json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined),
      credentials: 'same-origin',
    });
    const body = await res.json().catch(() => ({}));
    // An expired session anywhere sends the admin back to the login page
    // (but a failed sign-in attempt itself must stay on the form to show its error).
    if (res.status === 401 && !path.startsWith('/auth/')) {
      window.location.assign(`${BASE_PATH}/login`);
    }
    if (!res.ok) return { ok: false, status: res.status, error: body.error ?? `Request failed (${res.status}).`, fieldErrors: body.fieldErrors };
    return { ok: true, data: body.data as T };
  } catch {
    return { ok: false, status: 0, error: 'Network error. Check your connection and try again.' };
  }
}
