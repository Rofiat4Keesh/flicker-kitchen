/** Helpers for integration tests that call the running Admin Portal and Storefront over HTTP. */
import { randomBytes } from 'node:crypto';
import { prisma, type AdminRole } from '@flicker/db';
import { hashPassword } from '../../src/lib/auth/password';

export const ADMIN_URL = process.env.ADMIN_URL ?? 'http://127.0.0.1:3100/admin';
export const STOREFRONT_URL = process.env.STOREFRONT_URL ?? 'http://127.0.0.1:3100';
export const ORIGIN = new URL(ADMIN_URL).origin;
export const PASSWORD = 'integration-test-password-123';
/** Cloudflare's published Turnstile dummy token; the test servers verify it against a local mock siteverify. */
export const TURNSTILE_TEST_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
export { prisma };

export const uid = () => randomBytes(4).toString('hex');

// Each test file uses its own fake client IP so rate limiting in one test does not affect another.
let defaultIp = `10.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
export const setIp = (ip: string) => (defaultIp = ip);

type ReqOpts = { method?: string; json?: unknown; form?: FormData; cookie?: string; origin?: string | null; ip?: string; headers?: Record<string, string> };

export async function call(path: string, opts: ReqOpts = {}) {
  const method = opts.method ?? (opts.json !== undefined || opts.form ? 'POST' : 'GET');
  const headers: Record<string, string> = { 'x-forwarded-for': opts.ip ?? defaultIp, 'x-turnstile-token': TURNSTILE_TEST_TOKEN, ...opts.headers };
  if (opts.json !== undefined) headers['content-type'] = 'application/json';
  if (opts.cookie) headers.cookie = opts.cookie;
  const origin = opts.origin === undefined ? ORIGIN : opts.origin;
  if (origin && method !== 'GET') headers.origin = origin;
  // basePath root is /admin (Next redirects /admin/ → /admin).
  const res = await fetch(`${ADMIN_URL}${path === '/' ? '' : path}`, {
    method,
    headers,
    body: opts.form ?? (opts.json !== undefined ? JSON.stringify(opts.json) : undefined),
    redirect: 'manual',
  });
  const text = await res.text();
  let body: any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

/** Creates an admin directly in the database (test fixture) and returns its credentials. */
export async function createAdmin(role: AdminRole, overrides: { isActive?: boolean; mustChangePassword?: boolean } = {}) {
  const email = `it-${role.toLowerCase()}-${uid()}@flicker.test`;
  const user = await prisma.adminUser.create({
    data: { email, name: `IT ${role} ${uid()}`, role, passwordHash: await hashPassword(PASSWORD), isActive: overrides.isActive ?? true, mustChangePassword: overrides.mustChangePassword ?? false },
  });
  return { ...user, password: PASSWORD };
}

export async function login(email: string, password = PASSWORD, ip?: string, headers?: Record<string, string>) {
  const res = await call('/api/auth/login', { json: { email, password }, ip, headers });
  const setCookie = res.headers.get('set-cookie') ?? '';
  const token = /fk_admin_session=([^;]+)/.exec(setCookie)?.[1];
  return { ...res, setCookie, token, cookie: token ? `fk_admin_session=${token}` : undefined };
}

export async function loginAs(role: AdminRole) {
  const user = await createAdmin(role);
  const res = await login(user.email);
  if (res.status !== 200 || !res.cookie) throw new Error(`login failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { user, cookie: res.cookie };
}

/** A real 1×1 PNG. */
export const PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5f7a5d80000000049454e44ae426082',
  'hex',
);

export function imageForm(bytes: Buffer, name: string, type: string, field = 'files') {
  const form = new FormData();
  form.append(field, new Blob([new Uint8Array(bytes)], { type }), name);
  return form;
}

export async function storefront(path: string) {
  const res = await fetch(`${STOREFRONT_URL}${path}`);
  return res;
}
