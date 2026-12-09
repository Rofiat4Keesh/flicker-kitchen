import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { call, createAdmin, login, loginAs, prisma, uid } from './helpers';

after(() => prisma.$disconnect());

const NEW_PW = 'brand-new-password-2';

describe('role enforcement (server-side)', () => {
  test('ADMIN can use products, categories, inventory, orders and customers', async () => {
    const { cookie } = await loginAs('ADMIN');
    for (const path of ['/api/products', '/api/categories', '/api/inventory', '/api/orders', '/api/customers', '/api/users']) {
      assert.equal((await call(path, { cookie })).status, 200, path);
    }
    for (const page of ['/', '/products', '/products/new', '/categories', '/inventory', '/orders', '/customers', '/account', '/users']) {
      assert.equal((await call(page, { cookie })).status, 200, page);
    }
  });

  test('sidebar shows each role only its own sections, grouped, with the account box', async () => {
    const pm = await loginAs('PRODUCT_MANAGER');
    const html = (await call('/products', { cookie: pm.cookie })).body as string;
    const sidebar = html.slice(html.indexOf('data-testid="admin-sidebar"'));
    assert.match(sidebar, />Main</);
    assert.match(sidebar, /href="\/admin\/products"/);
    assert.doesNotMatch(sidebar, /href="\/admin\/users"|href="\/admin\/orders"|>Team &amp; Access<|>Money<|>System</);
    assert.match(sidebar, /aria-current="page"/);
    assert.match(sidebar, /Sign out/);
    const sa = await loginAs('SUPER_ADMIN');
    const all = (await call('/', { cookie: sa.cookie })).body as string;
    for (const g of ['Main', 'Money', 'Team &amp; Access', 'System', 'More']) assert.match(all, new RegExp(`>${g}<`), g);
    // Each section appears once, each destination once (no duplicates), in the requested order.
    const saSidebar = all.slice(all.indexOf('data-testid="admin-sidebar"'));
    const groupOrder = ['Main', 'Money', 'Team &amp; Access', 'System', 'More'].map((g) => saSidebar.indexOf(`>${g}<`));
    assert.deepEqual([...groupOrder].sort((a, b) => a - b), groupOrder);
    for (const label of ['Stock', 'Reports', 'Payments', 'Staff', 'Access Control', 'Notifications', 'System Health', 'Emails', 'Activity', 'API &amp; Integrations']) assert.match(saSidebar, new RegExp(`>${label}<`), label);
    const navStart = saSidebar.indexOf('aria-label="Admin sections"');
    const desktopNav = saSidebar.slice(navStart, saSidebar.indexOf('</nav>', navStart));
    const hrefs = [...desktopNav.matchAll(/href="(\/admin[^"]*)"/g)].map((m) => m[1]);
    assert.equal(new Set(hrefs).size, hrefs.length, `duplicate links: ${hrefs.join(' ')}`);
    for (const h of ['/admin/inventory', '/admin/users', '/admin/audit', '/admin/reports', '/admin/payments', '/admin/access-control', '/admin/notifications', '/admin/system-health', '/admin/emails', '/admin/integrations']) assert.ok(hrefs.includes(h), h);
  });

  test('specialist roles are limited to their own area (API 403, pages -> /forbidden)', async () => {
    const pm = await loginAs('PRODUCT_MANAGER');
    assert.equal((await call('/api/products', { cookie: pm.cookie })).status, 200);
    assert.equal((await call('/api/orders', { cookie: pm.cookie })).status, 403);
    assert.equal((await call('/api/customers', { cookie: pm.cookie })).status, 403);
    const om = await loginAs('ORDER_MANAGER');
    assert.equal((await call('/api/orders', { cookie: om.cookie })).status, 200);
    assert.equal((await call('/api/products', { cookie: om.cookie })).status, 403);
    assert.equal((await call('/api/products', { cookie: om.cookie, json: { name: 'Nope', priceAmount: '1' } })).status, 403);
    for (const role of ['FINANCE_MANAGER', 'SUPPORT_STAFF'] as const) {
      const { cookie } = await loginAs(role);
      assert.equal((await call('/api/orders', { cookie })).status, 200, role);
      assert.equal((await call('/api/customers', { cookie })).status, 200, role);
      assert.equal((await call('/api/products', { cookie })).status, 403, role);
      assert.equal((await call('/api/users', { cookie })).status, 403, role);
      const page = await call('/products', { cookie });
      assert.equal(page.status, 307, role);
      assert.match(page.headers.get('location') ?? '', /\/admin\/forbidden$/);
    }
  });

  test('ADMIN cannot see settings, and cannot create, edit or reset Super Admins or Admins', async () => {
    const { cookie } = await loginAs('ADMIN');
    const superAdmin = await createAdmin('SUPER_ADMIN');
    const otherAdmin = await createAdmin('ADMIN');
    const settings = await call('/settings', { cookie });
    assert.equal(settings.status, 307);
    for (const role of ['SUPER_ADMIN', 'ADMIN']) {
      assert.equal((await call('/api/users', { cookie, json: { email: `x-${uid()}@flicker.test`, name: 'X', role, password: 'long-enough-password' } })).status, 403, role);
    }
    for (const target of [superAdmin, otherAdmin]) {
      assert.equal((await call(`/api/users/${target.id}`, { cookie, method: 'PATCH', json: { isActive: false } })).status, 403);
      assert.equal((await call(`/api/users/${target.id}/password`, { cookie, json: { password: 'another-long-password' } })).status, 403);
    }
    const staff = await createAdmin('SUPPORT_STAFF');
    assert.equal((await call(`/api/users/${staff.id}`, { cookie, method: 'PATCH', json: { role: 'SUPER_ADMIN' } })).status, 403, 'cannot promote to Super Admin');
    assert.equal((await call(`/api/users/${staff.id}`, { cookie, method: 'PATCH', json: { role: 'ORDER_MANAGER' } })).status, 200, 'can move between junior roles');
    const created = await call('/api/users', { cookie, json: { email: `pm-${uid()}@flicker.test`, name: 'PM', role: 'PRODUCT_MANAGER', password: 'temporary-password-1' } });
    assert.equal(created.status, 201);
    assert.equal((await prisma.adminUser.findUniqueOrThrow({ where: { id: superAdmin.id } })).isActive, true, 'nothing changed');
  });

  test('SUPER_ADMIN creates users with temporary passwords that must be changed at first sign-in', async () => {
    const { cookie } = await loginAs('SUPER_ADMIN');
    assert.equal((await call('/users', { cookie })).status, 200);
    assert.equal((await call('/settings', { cookie })).status, 200);
    const email = `new-admin-${uid()}@flicker.test`;
    const created = await call('/api/users', { cookie, json: { email, name: 'New Admin', role: 'ADMIN', password: 'temporary-password-1' } });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.passwordHash, undefined, 'password hash never returned');
    assert.equal(created.body.data.mustChangePassword, true);
    assert.equal((await call('/api/users', { cookie, json: { email, name: 'Dup', role: 'ADMIN', password: 'temporary-password-1' } })).status, 409);
    const weak = await call('/api/users', { cookie, json: { email: `w-${uid()}@flicker.test`, name: 'W', role: 'ADMIN', password: 'short' } });
    assert.equal(weak.status, 400);
    assert.ok(weak.body.fieldErrors.password);

    // Temporary password: signed in, but every page and API is blocked until it is changed.
    const s = await login(email, 'temporary-password-1');
    assert.equal(s.status, 200);
    assert.equal(s.body.data.mustChangePassword, true);
    assert.equal((await call('/api/products', { cookie: s.cookie })).status, 403);
    const page = await call('/products', { cookie: s.cookie });
    assert.equal(page.status, 307);
    assert.match(page.headers.get('location') ?? '', /\/admin\/change-password$/);
    assert.equal((await call('/change-password', { cookie: s.cookie })).status, 200);
    assert.equal((await call('/api/account/password', { cookie: s.cookie, json: { currentPassword: 'temporary-password-1', newPassword: 'temporary-password-1' } })).status, 400, 'must differ');
    assert.equal((await call('/api/account/password', { cookie: s.cookie, json: { currentPassword: 'temporary-password-1', newPassword: NEW_PW } })).status, 200);
    assert.equal((await call('/api/products', { cookie: s.cookie })).status, 200, 'unlocked after the change');
    assert.equal((await call('/change-password', { cookie: s.cookie })).status, 307, 'page no longer needed');

    // Promoting signs them out so new permissions apply.
    const id = created.body.data.id;
    assert.equal((await call(`/api/users/${id}`, { cookie, method: 'PATCH', json: { role: 'SUPER_ADMIN' } })).status, 200);
    assert.equal((await call('/api/products', { cookie: s.cookie })).status, 401);

    // Reset sets a new temporary password and signs out everywhere.
    const s2 = await login(email, NEW_PW);
    assert.equal((await call(`/api/users/${id}/password`, { cookie, json: { password: 'reset-temp-password-3' } })).status, 200);
    assert.equal((await call('/api/products', { cookie: s2.cookie })).status, 401);
    assert.equal((await login(email, NEW_PW)).status, 401);
    const s3 = await login(email, 'reset-temp-password-3');
    assert.equal(s3.body.data.mustChangePassword, true);

    assert.equal((await call(`/api/users/${id}`, { cookie, method: 'PATCH', json: { isActive: false } })).status, 200);
    assert.equal((await login(email, 'reset-temp-password-3')).status, 401);
  });

  test('nobody can change their own role or deactivate themselves', async () => {
    const { user, cookie } = await loginAs('SUPER_ADMIN');
    assert.equal((await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { isActive: false } })).status, 400);
    assert.equal((await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { role: 'ADMIN' } })).status, 400);
    assert.equal((await call(`/api/users/${user.id}`, { cookie, method: 'PATCH', json: { name: 'Renamed' } })).status, 200);
  });

  test('the last active Super Admin can never be demoted or deactivated (service-level guard)', async () => {
    const { updateAdminUser } = await import('../../src/server/admin-users');
    const last = await createAdmin('SUPER_ADMIN');
    const others = await prisma.adminUser.findMany({ where: { role: 'SUPER_ADMIN', isActive: true, id: { not: last.id } }, select: { id: true } });
    await prisma.adminUser.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: false } });
    const actor = { id: 'someone-else', role: 'SUPER_ADMIN' as const };
    await assert.rejects(updateAdminUser(actor, last.id, { role: 'ADMIN' }), (e: any) => e.status === 409);
    await assert.rejects(updateAdminUser(actor, last.id, { isActive: false }), (e: any) => e.status === 409);
    const second = await createAdmin('SUPER_ADMIN');
    const ok = await updateAdminUser({ id: second.id, role: 'SUPER_ADMIN' }, last.id, { role: 'ADMIN' });
    assert.equal(ok.role, 'ADMIN');
    await prisma.adminUser.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { isActive: true } });
  });

  test('initial Super Admin and Admin provisioning is idempotent and never overwrites passwords', async () => {
    const { provisionAdmins } = await import('../../src/server/provision');
    const sa = `sa-${uid()}@flicker.test`;
    const ad = `ad-${uid()}@flicker.test`;
    const env = { ADMIN_SUPERADMIN_EMAIL: sa, ADMIN_SUPERADMIN_PASSWORD: 'Initial-Super-Pass-1', ADMIN_ADMIN_EMAIL: ad, ADMIN_ADMIN_PASSWORD: 'Initial-Admin-Pass-2' };
    const first = await provisionAdmins(env);
    assert.deepEqual(first.map((r) => r.outcome), ['created', 'created']);
    assert.ok(first.every((r) => !r.message.includes('Initial-')), 'passwords never appear in messages');
    const rows = await prisma.adminUser.findMany({ where: { email: { in: [sa, ad] } }, orderBy: { role: 'asc' } });
    assert.deepEqual(rows.map((r) => [r.role, r.mustChangePassword]).sort(), [['ADMIN', true], ['SUPER_ADMIN', true]]);

    // Both can sign in with the temporary password and must change it.
    const sLogin = await login(sa, 'Initial-Super-Pass-1');
    const aLogin = await login(ad, 'Initial-Admin-Pass-2');
    assert.equal(sLogin.status, 200);
    assert.equal(aLogin.status, 200);
    assert.equal((await call('/api/account/password', { cookie: sLogin.cookie, json: { currentPassword: 'Initial-Super-Pass-1', newPassword: 'Owner-Chosen-Pass-9' } })).status, 200);

    // Redeploy with different values: nothing is overwritten.
    const again = await provisionAdmins({ ...env, ADMIN_SUPERADMIN_PASSWORD: 'Something-Else-123', ADMIN_ADMIN_PASSWORD: 'Something-Else-456' });
    assert.deepEqual(again.map((r) => r.outcome), ['exists', 'exists']);
    assert.equal((await login(sa, 'Something-Else-123')).status, 401);
    assert.equal((await login(sa, 'Owner-Chosen-Pass-9')).status, 200);
    assert.equal((await login(ad, 'Initial-Admin-Pass-2')).status, 200);

    // Super Admin reaches settings, Admin does not.
    const s = await login(sa, 'Owner-Chosen-Pass-9');
    assert.equal((await call('/settings', { cookie: s.cookie })).status, 200);
    assert.equal((await call('/api/account/password', { cookie: aLogin.cookie, json: { currentPassword: 'Initial-Admin-Pass-2', newPassword: 'Admin-Chosen-Pass-8' } })).status, 200);
    assert.equal((await call('/settings', { cookie: aLogin.cookie })).status, 307);

    // Logout ends the session.
    assert.equal((await call('/api/auth/logout', { cookie: s.cookie, method: 'POST' })).status, 200);
    assert.equal((await call('/api/products', { cookie: s.cookie })).status, 401);

    // Weak or missing values are reported, not created.
    const bad = await provisionAdmins({ ADMIN_SUPERADMIN_EMAIL: `x-${uid()}@flicker.test`, ADMIN_SUPERADMIN_PASSWORD: 'short' });
    assert.deepEqual(bad.map((r) => r.outcome), ['invalid', 'skipped']);
  });

  test('state-changing requests from another origin (CSRF) are rejected', async () => {
    const { cookie } = await loginAs('SUPER_ADMIN');
    assert.equal((await call('/api/categories', { cookie, json: { name: `Evil ${uid()}` }, origin: 'https://evil.example' })).status, 403);
    assert.equal((await call('/api/categories', { cookie, json: { name: `None ${uid()}` }, origin: null })).status, 403);
  });
});
