#!/usr/bin/env node
// Runs the Storefront and the Admin Portal together with one command (no extra packages).
//   npm run dev     -> development mode
//   npm start       -> production mode (after `npm run build`)
// Open http://localhost:3000 (shop) and http://localhost:3000/admin (Admin Portal).
// The admin app listens internally on port 3001; the Storefront forwards /admin to it.
import { spawn } from 'node:child_process';

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const apps = [
  { name: 'storefront', workspace: 'flicker-kitchen-storefront', color: '\x1b[32m' },
  { name: 'admin     ', workspace: 'flicker-kitchen-admin', color: '\x1b[33m' },
];

const children = apps.map(({ name, workspace, color }) => {
  const child = spawn(npm, ['run', mode, '-w', workspace], {
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    // Own process group on macOS/Linux so stopping kills npm AND the Next.js servers it started.
    detached: process.platform !== 'win32',
  });
  const prefix = (chunk) => chunk.toString().split(/\r?\n/).filter(Boolean).map((l) => `${color}[${name}]\x1b[0m ${l}`).join('\n');
  child.stdout.on('data', (c) => console.log(prefix(c)));
  child.stderr.on('data', (c) => console.error(prefix(c)));
  child.on('exit', (code) => {
    console.log(`[${name.trim()}] stopped (exit code ${code}). Stopping everything.`);
    shutdown(code ?? 1);
  });
  return child;
});

console.log('\nFlicker Kitchen is starting...\n  Shop:          http://localhost:3000\n  Admin Portal:  http://localhost:3000/admin\n  (press Ctrl+C to stop)\n');

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(c.pid), '/T', '/F']);
    else {
      try {
        process.kill(-c.pid, 'SIGTERM');
      } catch {
        c.kill('SIGTERM');
      }
    }
  }
  setTimeout(() => process.exit(code), 500);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
