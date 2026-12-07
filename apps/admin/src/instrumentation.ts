/** Runs once when the Admin Portal server starts: provisions the initial admin accounts if configured. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { provisionAdmins } = await import('./server/provision');
    for (const r of await provisionAdmins()) console.log(`[provision] ${r.message}`);
  } catch (err) {
    console.error(`[provision] Could not provision admin accounts: ${err instanceof Error ? err.message.split('\n')[0] : 'unknown error'}`);
  }
}
