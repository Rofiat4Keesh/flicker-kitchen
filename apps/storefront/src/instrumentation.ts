/**
 * Runs once when the Storefront server starts: loads the integration credentials saved in
 * Admin → API & Integrations (Turnstile, MPGS test mode, email) into server memory and refreshes them every
 * 30 seconds, so a rotated key is used without a redeploy. Values never reach the browser.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { refreshCredentials, startCredentialRefresh } = await import('@flicker/db/credential-store');
    const r = await refreshCredentials();
    startCredentialRefresh();
    if (r.loaded) console.log(`[credentials] Using ${r.loaded} setting(s) saved in API & Integrations.`);
  } catch (err) {
    console.error(`[credentials] Could not load saved credentials: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
}
