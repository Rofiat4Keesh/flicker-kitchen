import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { call, loginAs, prisma } from './helpers';
import { getAnalytics } from '../../src/server/dashboard';

after(() => prisma.$disconnect());

describe('dashboard analytics', () => {
  test('figures come from real orders; paid revenue counts confirmed payments only; sales hidden from roles without order access', async () => {
    const a = await getAnalytics(30);
    const since = new Date(Date.now() - 30 * 86400_000);
    const placed = await prisma.order.count({ where: { createdAt: { gte: since }, status: { not: 'CANCELLED' } } });
    assert.equal(a.placed.reduce((n, r) => n + r.count, 0), placed);
    const paid = await prisma.order.count({ where: { createdAt: { gte: since }, paymentStatus: 'SUCCESSFUL' } });
    assert.equal(a.paid.reduce((n, r) => n + r.count, 0), paid);
    assert.equal(a.weekly.reduce((n, w) => n + w.orders, 0), placed);

    const { cookie: admin } = await loginAs('ADMIN');
    const page = await call('?days=7', { cookie: admin });
    assert.equal(page.status, 200);
    assert.match(page.body, /Sales, last <!-- -->7<!-- --> days|Sales, last 7 days/);
    assert.match(page.body, /Paid revenue/);
    const { cookie: pm } = await loginAs('PRODUCT_MANAGER');
    const pmPage = await call('/', { cookie: pm });
    assert.equal(pmPage.status, 200);
    assert.doesNotMatch(pmPage.body, /Paid revenue/);
  });
});
