import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { after, describe, test } from 'node:test';
import { call, createAdmin, login, prisma, PASSWORD, uid } from './helpers';

after(() => prisma.$disconnect());

describe('authentication', () => {
  test('signed-out requests are rejected (API 401, pages redirect to login)', async () => {
    assert.equal((await call('/api/products')).status, 401);
    assert.equal((await call('/api/users')).status, 401);
    const page = await call('/');
    assert.equal(page.status, 307);
    assert.match(page.headers.get('location') ?? '', /\/admin\/login$/);
    const deep = await call('/products/new');
    assert.match(deep.headers.get('location') ?? '', /\/admin\/login$/);
  });

  test('wrong password and unknown email give the same generic 401', async () => {
    const u = await createAdmin('ADMIN');
    const a = await login(u.email, 'wrong-password-123456');
    const b = await login(`nobody-${uid()}@flicker.test`, 'wrong-password-123456');
    assert.equal(a.status, 401);
    assert.equal(b.status, 401);
    assert.equal(a.body.error, 'Incorrect email or password.');
    assert.equal(b.body.error, a.body.error);
    assert.equal(a.token, undefined);
  });

  test('successful login sets a secure httpOnly cookie; only a hash of the token is stored', async () => {
    const u = await createAdmin('SUPER_ADMIN');
    const res = await login(u.email.toUpperCase(), PASSWORD, undefined, { 'x-forwarded-proto': 'https' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.role, 'SUPER_ADMIN');
    assert.match(res.setCookie, /HttpOnly/i);
    assert.match(res.setCookie, /Secure/i);
    assert.match(res.setCookie, /SameSite=lax/i);
    assert.match(res.setCookie, /Path=\/admin/i);
    assert.ok(res.token && res.token.length >= 40);
    const sessions = await prisma.adminSession.findMany({ where: { adminUserId: u.id } });
    assert.equal(sessions.length, 1);
    assert.notEqual(sessions[0].tokenHash, res.token);
    assert.equal(sessions[0].tokenHash, createHash('sha256').update(res.token!).digest('hex'));
    assert.ok(sessions[0].expiresAt.getTime() > Date.now() + 11 * 3600 * 1000);
    const updated = await prisma.adminUser.findUniqueOrThrow({ where: { id: u.id } });
    assert.ok(updated.lastLoginAt);
    const dash = await call('/', { cookie: res.cookie });
    assert.equal(dash.status, 200);
    assert.match(dash.body, /Orders by status/);
  });

  test('on plain http:// the cookie is not marked Secure, so browsers keep it (the preview sign-in loop)', async () => {
    const u = await createAdmin('ADMIN');
    const res = await login(u.email, PASSWORD, undefined, { 'x-forwarded-proto': 'http' });
    assert.equal(res.status, 200);
    assert.match(res.setCookie, /HttpOnly/i);
    assert.doesNotMatch(res.setCookie, /;\s*Secure/i);
    const me = await call('/api/auth/me', { cookie: res.cookie });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.email, u.email);
  });

  test('login from another origin is rejected', async () => {
    const u = await createAdmin('ADMIN');
    const res = await call('/api/auth/login', { json: { email: u.email, password: PASSWORD }, origin: 'https://evil.example' });
    assert.equal(res.status, 403);
    const none = await call('/api/auth/login', { json: { email: u.email, password: PASSWORD }, origin: null });
    assert.equal(none.status, 403);
  });

  test('logout deletes the server-side session', async () => {
    const u = await createAdmin('ADMIN');
    const { cookie } = await login(u.email);
    assert.equal((await call('/api/products', { cookie })).status, 200);
    const out = await call('/api/auth/logout', { method: 'POST', cookie });
    assert.equal(out.status, 200);
    assert.match(out.headers.get('set-cookie') ?? '', /fk_admin_session=;/);
    assert.equal(await prisma.adminSession.count({ where: { adminUserId: u.id } }), 0);
    assert.equal((await call('/api/products', { cookie })).status, 401);
  });

  test('expired sessions are rejected and removed', async () => {
    const u = await createAdmin('ADMIN');
    const { cookie } = await login(u.email);
    await prisma.adminSession.updateMany({ where: { adminUserId: u.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await call('/api/products', { cookie })).status, 401);
    const page = await call('/products', { cookie });
    assert.equal(page.status, 307);
    assert.equal(await prisma.adminSession.count({ where: { adminUserId: u.id } }), 0);
  });

  test('deactivated admins cannot sign in and existing sessions stop working', async () => {
    const u = await createAdmin('ADMIN');
    const { cookie } = await login(u.email);
    await prisma.adminUser.update({ where: { id: u.id }, data: { isActive: false } });
    assert.equal((await call('/api/products', { cookie })).status, 401);
    assert.equal((await login(u.email)).status, 401);
  });

  test('login is rate limited after 5 failures (even with the right password)', async () => {
    const u = await createAdmin('ADMIN');
    const ip = `10.99.${Math.floor(Math.random() * 250)}.1`;
    for (let i = 0; i < 5; i++) assert.equal((await login(u.email, `bad-password-${i}-xxxx`, ip)).status, 401);
    const blocked = await login(u.email, PASSWORD, ip);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal(blocked.token, undefined);
    // A different client IP is not blocked by that per-IP+account limit.
    assert.equal((await login(u.email, PASSWORD, '10.98.0.1')).status, 200);
  });

  test('malformed login bodies return 400', async () => {
    assert.equal((await call('/api/auth/login', { json: { email: 'not-an-email', password: 'x' } })).status, 400);
    assert.equal((await call('/api/auth/login', { json: {} })).status, 400);
  });
});
