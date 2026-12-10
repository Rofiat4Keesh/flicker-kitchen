/**
 * Loads Admin-saved credentials into the server's runtime overlay (credential-runtime.ts) and gives backend
 * services server-side access to stored credentials. Never import this from client components.
 */
import { setCredentialOverlay, setCredentialOverlayError } from './credential-runtime';
import { decryptValue, PROVIDERS, providerByKey, type EnvironmentName } from './credentials';
import { prisma } from './index';

export const ENVIRONMENTS_SETTING = 'integrations.environments';
/** Integrations staff switched off in the Admin (provider key → false). Missing means on. */
export const SWITCHES_SETTING = 'integrations.switches';

/** On/off state of each switchable integration (default: on). */
export async function integrationSwitches(): Promise<Record<string, boolean>> {
  const row = await prisma.storeSetting.findUnique({ where: { key: SWITCHES_SETTING } });
  const saved = (row?.value ?? {}) as Record<string, unknown>;
  return Object.fromEntries(PROVIDERS.filter((p) => p.switchable).map((p) => [p.key, saved[p.key] !== false]));
}

/** Which environment (Test / Production) each provider currently uses. MPGS is always Test. */
export async function activeEnvironments(): Promise<Record<string, EnvironmentName>> {
  const row = await prisma.storeSetting.findUnique({ where: { key: ENVIRONMENTS_SETTING } });
  const saved = (row?.value ?? {}) as Record<string, unknown>;
  const out: Record<string, EnvironmentName> = {};
  for (const p of PROVIDERS) {
    const v = saved[p.key];
    out[p.key] = p.fixedEnvironment ?? (v === 'TEST' || v === 'PRODUCTION' ? v : p.defaultEnvironment);
  }
  return out;
}

/**
 * Rebuilds the overlay from the database: for each catalogue provider, its active credentials in the
 * environment it currently uses. A value that cannot be decrypted is skipped (and reported by name only).
 */
export async function refreshCredentials(): Promise<{ loaded: number; skipped: string[] }> {
  try {
    const [envs, switches, rows] = await Promise.all([
      activeEnvironments(),
      integrationSwitches(),
      prisma.integrationCredential.findMany({ where: { isActive: true, provider: { in: PROVIDERS.map((p) => p.key) } } }),
    ]);
    const values: Record<string, string> = {};
    const sources: Record<string, string> = {};
    const skipped: string[] = [];
    // Resend last, so that it wins over "Other SMTP server" if both were saved.
    const order = (k: string) => (k === 'resend' ? 1 : 0);
    for (const row of [...rows].sort((a, b) => order(a.provider) - order(b.provider))) {
      const p = providerByKey(row.provider)!;
      if (row.environment !== envs[p.key]) continue;
      const field = p.fields.find((f) => f.name === row.name);
      if (!field) continue;
      try {
        values[field.env] = decryptValue(row);
        sources[field.env] = `${p.key}:${row.environment}`;
        for (const [k, v] of Object.entries(p.implies ?? {})) {
          values[k] = v;
          sources[k] = `${p.key}:${row.environment}`;
        }
      } catch {
        skipped.push(`${p.serviceName} ${row.name} (${row.environment})`);
      }
    }
    // Switched off in the Admin: e.g. TURNSTILE_ENABLED=false makes both apps skip the challenge.
    for (const [key, on] of Object.entries(switches)) {
      if (on) continue;
      const name = `${key.toUpperCase()}_ENABLED`;
      values[name] = 'false';
      sources[name] = `${key}:switch`;
    }
    setCredentialOverlay(values, sources);
    if (skipped.length) console.error(`[credentials] Could not decrypt: ${skipped.join(', ')}`);
    return { loaded: Object.keys(values).length, skipped };
  } catch (e) {
    // Keep the previous overlay (e.g. database briefly unreachable).
    const msg = e instanceof Error ? e.message.split('\n')[0] : 'unknown error';
    setCredentialOverlayError(msg);
    console.error(`[credentials] Refresh failed: ${msg}`);
    return { loaded: 0, skipped: [] };
  }
}

/** Starts the periodic refresh (once per server process). */
export function startCredentialRefresh(intervalMs = Number(process.env.CREDENTIALS_REFRESH_SECONDS || 30) * 1000) {
  const g = globalThis as unknown as { __flickerCredentialTimer?: ReturnType<typeof setInterval> };
  if (g.__flickerCredentialTimer) return;
  g.__flickerCredentialTimer = setInterval(() => void refreshCredentials(), Math.max(5_000, intervalMs));
  g.__flickerCredentialTimer.unref?.();
}

/**
 * Server-side access for backend integrations, including services added in the future:
 * the decrypted value of an active credential, or null. Never send the result to a browser.
 */
export async function getCredential(provider: string, name: string, environment?: EnvironmentName): Promise<string | null> {
  const env = environment ?? (await activeEnvironments())[provider] ?? 'PRODUCTION';
  const row = await prisma.integrationCredential.findUnique({ where: { provider_environment_name: { provider, environment: env, name } } });
  if (!row || !row.isActive) return null;
  return decryptValue(row);
}
