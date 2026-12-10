/**
 * Runs once when the Admin Portal server starts: provisions the initial admin accounts if configured,
 * creates the policies and cookie settings if they do not exist, publishes the system policy texts once
 * for policies with no published version, and applies the approved delivery zones once (see each service).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Credentials saved in Admin → API & Integrations (decrypted into server memory only), refreshed every 30 s.
  try {
    const { refreshCredentials, startCredentialRefresh } = await import('@flicker/db/credential-store');
    const r = await refreshCredentials();
    startCredentialRefresh();
    if (r.loaded) console.log(`[credentials] Using ${r.loaded} setting(s) saved in API & Integrations.`);
  } catch (err) {
    console.error(`[credentials] Could not load saved credentials: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
  try {
    const { provisionAdmins } = await import('./server/provision');
    for (const r of await provisionAdmins()) console.log(`[provision] ${r.message}`);
  } catch (err) {
    console.error(`[provision] Could not provision admin accounts: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
  try {
    const { ensurePolicyDefaults } = await import('./server/policies');
    const r = await ensurePolicyDefaults();
    if (r.policiesCreated) console.log(`[policies] Created ${r.policiesCreated} draft policies for review (not published).`);
    if (r.policiesRefreshed) console.log(`[policies] Refreshed ${r.policiesRefreshed} untouched system drafts to the latest text.`);
    if (r.policiesPublished) console.log(`[policies] Published ${r.policiesPublished} policies that had no published version (system text, management instruction).`);
  } catch (err) {
    console.error(`[policies] Could not set up policies: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
  try {
    const { ensureShippingDefaults } = await import('./server/shipping');
    const r = await ensureShippingDefaults();
    if ('created' in r) console.log(`[shipping] Applied the approved Nigerian delivery zones (${r.created.length} created, ${r.updated.length} updated).`);
  } catch (err) {
    console.error(`[shipping] Could not apply the approved delivery zones: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
  try {
    const { ensureProvisionalInternational } = await import('./server/shipping');
    const r = await ensureProvisionalInternational();
    if (r.applied) console.log('[shipping] Created the provisional international delivery rate (all countries without their own zone).');
  } catch (err) {
    console.error(`[shipping] Could not set up the provisional international rate: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
  // Automatic supplier ordering: every 2 minutes, paid orders waiting for CJ are sent (when the setting is
  // on and CJ is connected). Runs inside this server, so it works without a Coolify scheduled task.
  const minutes = Number(process.env.CJ_AUTO_ORDER_INTERVAL_MINUTES) || 2;
  const timer = setInterval(async () => {
    try {
      const { autoApproveCjOrders } = await import('./server/cj-orders');
      const r = await autoApproveCjOrders();
      if (r.sent || r.skipped.length) console.log(`[cj-auto] ${r.sent} order(s) sent to CJ; ${r.skipped.length} left for staff.`);
    } catch (err) {
      console.error(`[cj-auto] ${err instanceof Error ? err.message.split('\n')[0] : 'failed'}`);
    }
  }, Math.max(0.1, minutes) * 60_000);
  timer.unref?.();
}
