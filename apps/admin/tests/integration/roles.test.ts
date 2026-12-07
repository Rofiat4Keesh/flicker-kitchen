import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { call, createAdmin, login, loginAs, prisma, uid } from './helpers';

after(() => prisma.$disconnect());

describe('role enforcement (server-side)', () => {
  test('STAFF can use products, categories, inventory, orders and customers', async () => {
    const { cookie } = await loginAs('STAFF');
    for (const path of ['/api/products', '/api/categories', '/api/inventory', '/api/orders', '/api/customers']) {
      assert.equal((await call(path, { cookie })).status, 200, path);
    }
    for (const page of ['/', '/products', '/products/new', '/categories', '/inventory', '/orders', '/customers', '/account']) {
      assert.equal((await call(page, { cookie })).status, 200, page);
    }
  });

  test('STAFF is denied admin-user management and settings (API 403, pages → /forbidden)', async () => {
    const { cookie } = await loginAs('STAFF');
    const other = await createAdmin('STAFF');
    assert.equal((await call('/api/users', { cookie })).status, 403);
    assert.equal((await call('/api/users', { cookie, json: { email: `x-${uid()}@flicker.test`, name: 'X', role: 'OWNER', password: 'long-enough-password' } })).status, 403);
    assert.equal((await call(`/api/users/${other.id}`, { cookie, method: 'PATCH', json: { role: 'OWNER' } })).status, 403);
    assert.equal((await call(`/api/users/${other.id}/password`, { cookie, json: { password: 'another-long-password' } })).status, 403);
    for (const page of ['/users', `/users/${other.id}`, '/settings']) {
      const res = await call(page, { cookie });
      assert.equal(res.status, 307, page);
      assert.match(res.headers.get('location') ?? '', /\/admin\/forbidden$/);
    }
    const dash = await call('/', { cookie });
    assert.doesNotMatch(dash.body, /href="\/admin\/users"/, 'staff navigation hides Admin users');
    assert.equal((await prisma.adminUser.findUniqueOrThrow({ where: { id: other.id } })).role, 'STAFF', 'nothing changed');
  });

  test('OWNER can create, edit, deactivate and reset admin users', async () => {
    const { cookie } = await loginAs('OWNER');
    assert.equal((await call('/users', { cookie })).status, 200);
    assert.equal((await call('/settings', { cookie })).status, 200);
    const email = `new-staff-${uid()}@flicker.test`;
    const created = await call('/api/users', { cookie, json: { email, name: 'New Staff', role: 'STAFF', password: 'temporary-password-1' } });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.passwordHash, undefined, 'password hash never returned');
    assert.equal((await call('/api/users', { cookie, json: { email, name: 'Dup', role: 'STAFF', password: 'temporary-password-1' } })).status, 409);
    const weak = await call('/api/users', { cookie, json: { email: `w-${uid()}@flicker.test`, name: 'W', role: 'STAFF', password: 'short' } });
    assert.equal(weak.status, 400);
    assert.ok(weak.body.fieldErrors.password);

    // The new user can sign in; promoting them signs them out so new permissions apply.
    const s = await login(email, 'temporary-password-1');
    assert.equal(s.status, 200);
    const id = created.body.data.id;
    const promoted = await call(`/api/users/${id}`, { cookie, method: 'PATCH', json: { role: 'OWNER' } });
    assert.equal(promoted.status, 200);
    assert.equal((await call('/api/products', { cookie: s.cookie })).status, 401);

    // Password reset signs the user out everywhere.
    const s2 = await login(email, 'temporary-password-1');
    assert.equal((await call(`/api/users/${id}/password`, { cookie, json: { password: 'brand-new-password-2' } })).status, 200);
    assert.equal((await call('/api/products', { cookie: s2.cookie })).status, 401);
    assert.equal((await login(email, 'temporary-password-1')).status, 401);
    assert.equal((await login(email, 'brand-new-password-2')).status, 200);

    // Deactivate.
    assert.equal((await call(`/api/users/${id}`, { cookie, method: 'PATCH', json: { isActive: false } })).status, 200);
    assert.equal((await login(email, 'brand-new-password-2')).status, 401);
  });

  test('an Owner cannot demote or deactivate themselves, and the last active Owner is protected', async () => {
    const { user, cookie } = await loginAs('OWNER');
    const self1 = await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { isActive: false } });
    assert.equal(self1.status, 400);
    const self2 = await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { role: 'STAFF' } });
    assert.equal(self2.status, 400);
    assert.equal((await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { name: 'Renamed Owner' } })).status, 200);

  });

  test('the last active Owner can never be demoted or deactivated (service-level guard)', async () => {
    // Through HTTP this is unreachable (the acting Owner is always a second active Owner), so the
    // defence-in-depth guard is exercised directly against the database.
    const { updateAdminUser } = await import('../../src/server/admin-users');
    const last = await createAdmin('OWNER');
    await prisma.adminUser.updateMany({ where: { role: 'OWNER', id: { not: last.id } }, data: { isActive: false } });
    await assert.rejects(updateAdminUser('someone-else', last.id, { role: 'STAFF' }), (e: any) => e.status === 409);
    await assert.rejects(updateAdminUser('someone-else', last.id, { isActive: false }), (e: any) => e.status === 409);
    assert.equal((await prisma.adminUser.findUniqueOrThrow({ where: { id: last.id } })).role, 'OWNER');
    const second = await createAdmin('OWNER');
    const ok = await updateAdminUser(second.id, last.id, { role: 'STAFF' });
    assert.equal(ok.role, 'STAFF');
  });

  test('state-changing requests from another origin (CSRF) are rejected', async () => {
    const { cookie } = await loginAs('OWNER');
    const evil = await call('/api/categories', { cookie, json: { name: `Evil ${uid()}` }, origin: 'https://evil.example' });
    assert.equal(evil.status, 403);
    const none = await call('/api/categories', { cookie, json: { name: `None ${uid()}` }, origin: null });
    assert.equal(none.status, 403);
  });
});
