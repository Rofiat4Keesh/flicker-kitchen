/**
 * Runtime view of integration settings: the server environment (Coolify variables) overlaid with the
 * credentials saved in Admin → API & Integrations (decrypted in server memory only).
 *
 * Integrations read their settings through runtimeEnv() instead of process.env, so a credential saved or
 * rotated in the Admin Portal is used by the Storefront and Admin servers without a redeploy. The overlay is
 * filled by credential-store.ts (refreshed every 30 s and right after an admin change).
 *
 * The overlay lives on globalThis so every bundle of the same Next.js server (instrumentation, route
 * handlers, pages) shares one copy. It is never sent to a browser.
 */
type Env = Record<string, string | undefined>;
type State = { values: Record<string, string>; sources: Record<string, string>; loadedAt: number | null; error: string | null };

const KEY = Symbol.for('flicker.credentialOverlay');
const g = globalThis as unknown as Record<symbol, State | undefined>;

function state(): State {
  return (g[KEY] ??= { values: {}, sources: {}, loadedAt: null, error: null });
}

/** Environment variables with Admin-saved credentials taking precedence. Server-side only. */
export function runtimeEnv(): Env {
  const s = state();
  return Object.keys(s.values).length ? { ...process.env, ...s.values } : process.env;
}

/** Replaces the overlay. values: env var name → value; sources: env var name → "provider:ENVIRONMENT". */
export function setCredentialOverlay(values: Record<string, string>, sources: Record<string, string>) {
  const s = state();
  s.values = values;
  s.sources = sources;
  s.loadedAt = Date.now();
  s.error = null;
}

export function setCredentialOverlayError(message: string) {
  state().error = message.slice(0, 300);
}

/** Where a variable currently comes from: an Admin-saved credential, the server environment, or nowhere. */
export function settingSource(name: string): { from: 'admin'; credential: string } | { from: 'environment' } | null {
  const s = state();
  if (s.values[name] !== undefined) return { from: 'admin', credential: s.sources[name] };
  return process.env[name]?.trim() ? { from: 'environment' } : null;
}

export function overlayStatus() {
  const s = state();
  return { loadedAt: s.loadedAt ? new Date(s.loadedAt).toISOString() : null, error: s.error, variables: Object.keys(s.values).sort() };
}
