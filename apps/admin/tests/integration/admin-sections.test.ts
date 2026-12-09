import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, uid } from './helpers';
import { getSalesReport, lagosDay, parseRange } from '../../src/server/reports';

after(() => prisma.$disconnect());

/** Sidebar sections added with the Main / Money / Team & Access / System / More layout. */
const PAGES: Record<string, RegExp> = {
  '/reports': /Reports/,
  '/payments': /Payments/,
  '/access-control': /Access control/,
  '/notifications': /Notifications/,
  '/system-health': /System health/,
  '/emails': /Email provider: not configured/,
  '/integrations': /Mastercard Payment Gateway Services/,
};

let orderNumber = '';
let reference = '';

before(async () => {
  const product = await prisma.product.create({ data: { name: `Report Pot ${uid()}`, slug: `report-pot-${uid()}`, sku: `RP-${uid()}`, priceAmount: '15000', status: 'ACTIVE', stockQuantity: 10 } });
  orderNumber = `FK-IT-${uid()}`;
  const order = await prisma.order.create({
    data: {
      orderNumber, subtotal: '30000', shippingAmount: '2500', total: '32500', contactEmail: `report-${uid()}@example.test`,
      shippingCountry: 'NG', shippingAddress: { fullName: 'Report Customer', line1: '1 Test Close', city: 'Ikeja', state: 'Lagos', country: 'NG' },
      items: { create: { productId: product.id, productName: product.name, unitPrice: '15000', quantity: 2, lineTotal: '30000' } },
    },
  });
  reference = `FK-PAY-${uid()}`;
  await prisma.paymentTransaction.create({ data: { orderId: order.id, provider: 'MPGS', reference, status: 'FAILED', amountMinor: 3250000, testMode: true, gatewayResponse: 'DECLINED' } });
});

describe('admin sections (sidebar reorganisation)', () => {
  test('Super Admin can open every new section', async () => {
    const { cookie } = await loginAs('SUPER_ADMIN');
    for (const [path, re] of Object.entries(PAGES)) {
      const res = await call(path, { cookie });
      assert.equal(res.status, 200, path);
      assert.match(res.body, re, path);
    }
  });

  test('permissions are enforced on the server for each section', async () => {
    const expect: Record<string, Record<string, boolean>> = {
      ADMIN: { '/reports': true, '/payments': true, '/access-control': true, '/notifications': true, '/system-health': false, '/emails': false, '/integrations': false },
      FINANCE_MANAGER: { '/reports': true, '/payments': true, '/access-control': false, '/notifications': true, '/system-health': false, '/emails': false, '/integrations': false },
      ORDER_MANAGER: { '/reports': true, '/payments': true, '/access-control': false, '/notifications': true, '/system-health': false },
      PRODUCT_MANAGER: { '/reports': false, '/payments': false, '/access-control': false, '/notifications': true, '/system-health': false },
      SUPPORT_STAFF: { '/reports': false, '/payments': false, '/access-control': false, '/notifications': true, '/emails': false },
    };
    for (const [role, pages] of Object.entries(expect)) {
      const { cookie } = await loginAs(role as never);
      for (const [path, allowed] of Object.entries(pages)) {
        const res = await call(path, { cookie });
        if (allowed) assert.equal(res.status, 200, `${role} ${path}`);
        else assert.match(res.headers.get('location') ?? '', /\/admin\/forbidden$/, `${role} ${path} (${res.status})`);
      }
      const csv = await call('/api/reports/export', { cookie });
      assert.equal(csv.status, pages['/reports'] ? 200 : 403, `${role} CSV`);
    }
    assert.equal((await call('/api/reports/export')).status, 401);
  });

  test('reports match the database, and the CSV has orders but no customer contact details', async () => {
    const range = parseRange({});
    assert.equal(range.to, lagosDay(new Date()));
    const r = await getSalesReport(range);
    const since = new Date(Date.parse(`${range.from}T00:00:00Z`) - 3600_000);
    const placed = await prisma.order.count({ where: { createdAt: { gte: since }, status: { not: 'CANCELLED' } } });
    assert.equal(r.placed.reduce((n, x) => n + x.count, 0), placed);
    assert.equal(r.daily.reduce((n, d) => n + d.orders, 0), placed);
    assert.ok(r.regions.some((x) => x.label === 'Lagos'));
    // Invalid or reversed dates fall back safely.
    assert.deepEqual(parseRange({ from: '2026-13-40', to: 'x' }).to, lagosDay(new Date()));
    const rev = parseRange({ from: '2026-06-10', to: '2026-06-01' });
    assert.equal(rev.from, rev.to);

    const { cookie } = await loginAs('FINANCE_MANAGER');
    const csv = await call('/api/reports/export', { cookie });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') ?? '', /text\/csv/);
    assert.match(csv.body, new RegExp(orderNumber));
    assert.doesNotMatch(csv.body, /@example\.test|Report Customer|1 Test Close/);
    const page = await call('/reports', { cookie });
    assert.match(page.body, /Download CSV/);
  });

  test('payments list shows MPGS attempts, and failed attempts raise a notification', async () => {
    const { cookie } = await loginAs('FINANCE_MANAGER');
    const page = await call('/payments?status=FAILED', { cookie });
    assert.equal(page.status, 200);
    assert.match(page.body, new RegExp(reference));
    assert.match(page.body, /DECLINED/);
    const n = await call('/notifications', { cookie });
    assert.match(n.body, /Failed payment attempts/);
    // Product managers cannot act on payments, so they are not told about them.
    const pm = await loginAs('PRODUCT_MANAGER');
    assert.doesNotMatch((await call('/notifications', { cookie: pm.cookie })).body, /Failed payment attempts/);
  });

  test('access control shows the enforced permission table; system health runs live checks', async () => {
    const { cookie } = await loginAs('SUPER_ADMIN');
    const ac = await call('/access-control', { cookie });
    assert.match(ac.body, /data-testid="access-matrix"/);
    assert.match(ac.body, /reports:view/);
    const h = await call('/system-health', { cookie });
    assert.match(h.body, /data-check="database" data-ok="true"/);
    assert.match(h.body, /data-check="migrations" data-ok="true"/);
    const i = await call('/integrations', { cookie });
    assert.match(i.body, /Email delivery/);
    assert.doesNotMatch(i.body, /MPGS_API_PASSWORD=|apiPassword/);
  });
});
