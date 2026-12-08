import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { OrderStatus, PaymentStatus } from '@flicker/db';
import { call, loginAs, prisma, uid } from './helpers';

let cookie: string;
let customerId: string;
let productId: string;

// Clearly-marked test fixtures, created directly in the disposable test database.
async function makeOrder(status: OrderStatus, paymentStatus: PaymentStatus) {
  return prisma.order.create({
    data: {
      orderNumber: `FK-IT-${uid()}`,
      customerId,
      status,
      paymentStatus,
      subtotal: '30000',
      shippingAmount: '2500',
      total: '32500',
      shippingAddress: { fullName: 'Test Customer', line1: '1 Test Close', city: 'Abuja', country: 'NG' },
      items: { create: { productId, productName: 'Fixture Pot', unitPrice: '15000', quantity: 2, lineTotal: '30000' } },
    },
  });
}

before(async () => {
  ({ cookie } = await loginAs('ADMIN'));
  const c = await prisma.customer.create({ data: { email: `it-customer-${uid()}@flicker.test`, firstName: 'Ada', lastName: `Tester${uid()}`, phone: '+2340000000' } });
  customerId = c.id;
  const p = await prisma.product.create({ data: { name: 'Fixture Pot', slug: `fixture-pot-${uid()}`, priceAmount: '15000' } });
  productId = p.id;
});
after(() => prisma.$disconnect());

describe('orders', () => {
  test('fulfilment flow PAID → PROCESSING → SHIPPED → DELIVERED', async () => {
    const o = await makeOrder('PAID', 'SUCCESSFUL');
    for (const next of ['PROCESSING', 'SHIPPED', 'DELIVERED']) {
      const res = await call(`/api/orders/${o.id}/status`, { cookie, json: { status: next } });
      assert.equal(res.status, 200, `${next}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.data.status, next);
    }
    const back = await call(`/api/orders/${o.id}/status`, { cookie, json: { status: 'SHIPPED' } });
    assert.equal(back.status, 409);
    assert.equal((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).status, 'DELIVERED');
  });

  test('payment statuses cannot be set from the Admin Portal', async () => {
    const o = await makeOrder('PENDING', 'UNPAID');
    const paid = await call(`/api/orders/${o.id}/status`, { cookie, json: { status: 'PAID' } });
    assert.equal(paid.status, 409);
    assert.match(paid.body.error, /payment/i);
    const refunded = await call(`/api/orders/${o.id}/status`, { cookie, json: { status: 'REFUNDED' } });
    assert.equal(refunded.status, 409);
    const skip = await call(`/api/orders/${o.id}/status`, { cookie, json: { status: 'PROCESSING' } });
    assert.equal(skip.status, 409, 'unpaid orders cannot be fulfilled');
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    assert.deepEqual([after.status, after.paymentStatus], ['PENDING', 'UNPAID']);
  });

  test('only unpaid pending orders can be cancelled', async () => {
    const unpaid = await makeOrder('PENDING', 'UNPAID');
    assert.equal((await call(`/api/orders/${unpaid.id}/status`, { cookie, json: { status: 'CANCELLED' } })).status, 200);
    const inFlight = await makeOrder('PENDING', 'PENDING');
    assert.equal((await call(`/api/orders/${inFlight.id}/status`, { cookie, json: { status: 'CANCELLED' } })).status, 409);
    const paid = await makeOrder('PAID', 'SUCCESSFUL');
    assert.equal((await call(`/api/orders/${paid.id}/status`, { cookie, json: { status: 'CANCELLED' } })).status, 409);
  });

  test('invalid input and unknown orders', async () => {
    const o = await makeOrder('PAID', 'SUCCESSFUL');
    assert.equal((await call(`/api/orders/${o.id}/status`, { cookie, json: { status: 'LOST' } })).status, 400);
    assert.equal((await call('/api/orders/nope/status', { cookie, json: { status: 'PROCESSING' } })).status, 404);
    assert.equal((await call(`/api/orders/${o.id}/status`, { json: { status: 'PROCESSING' } })).status, 401);
  });

  test('list filters, detail, customer views and dashboard counts', async () => {
    const o = await makeOrder('PAID', 'SUCCESSFUL');
    const byNumber = await call(`/api/orders?q=${o.orderNumber}`, { cookie });
    assert.equal(byNumber.body.data.total, 1);
    const byStatus = await call('/api/orders?status=PAID&paymentStatus=SUCCESSFUL', { cookie });
    assert.ok(byStatus.body.data.items.every((i: any) => i.status === 'PAID' && i.paymentStatus === 'SUCCESSFUL'));
    assert.ok(byStatus.body.data.items.some((i: any) => i.id === o.id));
    const today = new Date(Date.now() + 60 * 60 * 1000).toISOString().slice(0, 10); // Lagos (UTC+1) calendar day, as the filter uses
    const byDate = await call(`/api/orders?q=${o.orderNumber}&from=${today}&to=${today}`, { cookie });
    assert.equal(byDate.body.data.total, 1);
    const detail = await call(`/api/orders/${o.id}`, { cookie });
    assert.equal(detail.body.data.items.length, 1);
    const page = await call(`/orders/${o.id}`, { cookie });
    assert.equal(page.status, 200);
    assert.ok(page.body.includes(o.orderNumber));
    assert.ok(page.body.includes('Processing'), 'next allowed status offered');
    assert.equal((await call('/orders?status=PAID', { cookie })).status, 200);

    const customers = await call(`/api/customers?q=${encodeURIComponent('Ada')}`, { cookie });
    assert.ok(customers.body.data.items.some((c: any) => c.id === customerId));
    const cust = await call(`/api/customers/${customerId}`, { cookie });
    assert.ok(cust.body.data.orders.length >= 1);
    assert.equal((await call(`/customers/${customerId}`, { cookie })).status, 200);
    assert.equal((await call(`/api/customers/${customerId}`, { cookie, method: 'PATCH', json: {} })).status, 405, 'customers are read-only');

    const paidCount = await prisma.order.count({ where: { status: 'PAID' } });
    const dash = await call('/', { cookie });
    assert.equal(dash.status, 200);
    assert.ok(dash.body.includes(o.orderNumber), 'recent orders on dashboard');
    assert.match(dash.body, new RegExp(`href="/admin/orders\\?status=PAID"[^>]*>.*?>${paidCount}<`, 's'));
  });
});
