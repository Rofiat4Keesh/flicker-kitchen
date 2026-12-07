'use client';
export type ApiResult<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; fieldErrors?: Record<string, string[]> };

/** Calls the Storefront API and normalises errors for forms. */
export async function api<T = unknown>(path: string, init: { method?: string; json?: unknown } = {}): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method: init.method ?? (init.json !== undefined ? 'POST' : 'GET'),
      headers: init.json !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: init.json !== undefined ? JSON.stringify(init.json) : undefined,
      credentials: 'same-origin',
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, status: res.status, error: body.error ?? `Request failed (${res.status}).`, fieldErrors: body.fieldErrors };
    return { ok: true, status: res.status, data: body.data as T };
  } catch {
    return { ok: false, status: 0, error: 'Network error. Check your connection and try again.' };
  }
}
