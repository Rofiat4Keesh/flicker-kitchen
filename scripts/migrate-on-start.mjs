#!/usr/bin/env node
// Applies committed database migrations before the Admin Portal starts (`prisma migrate deploy`).
// This is non-destructive: it only runs migration files from packages/db/prisma/migrations that have
// not been applied yet, and never resets or drops data. Without it, a fresh Coolify database has no
// tables and admin sign-in fails.
//   AUTO_MIGRATE=false   turn this off (then run `npm run db:deploy` yourself)
// A failure is logged but does not stop the server, so the problem is visible in the logs and the
// Admin Portal's Settings page instead of the app crash-looping.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (process.env.AUTO_MIGRATE === 'false') {
  console.log('[migrate] AUTO_MIGRATE=false - skipping database migrations.');
} else if (!process.env.DATABASE_URL) {
  console.log('[migrate] DATABASE_URL is not set - skipping database migrations.');
} else {
  console.log('[migrate] Applying pending database migrations (prisma migrate deploy)...');
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npm, ['run', 'migrate:deploy', '-w', '@flicker/db'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status === 0) console.log('[migrate] Database is up to date.');
  else console.error(`[migrate] WARNING: migrations failed (exit ${r.status ?? r.error?.message}). Check DATABASE_URL and the log above; run "npm run db:deploy" manually.`);
}
