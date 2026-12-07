/**
 * Runs once when the Admin Portal server starts: provisions the initial admin accounts if configured,
 * and creates the initial DRAFT policies and cookie settings if they do not exist (never changes existing ones).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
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
    if (r.policiesRefreshed) console.log(`[policies] Refreshed ${r.policiesRefreshed} untouched system drafts to the latest draft text (not published).`);
  } catch (err) {
    console.error(`[policies] Could not create initial drafts: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
}
