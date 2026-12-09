import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let admin: string;

async function sf(path: string, opts: { json?: unknown; cookie?: string } = {}) {
  const method = opts.json !== undefined ? 'POST' : 'GET';
  const headers: Record<string, string> = { 'x-forwarded-for': `10.6.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
  if (opts.json !== undefined) Object.assign(headers, { 'content-type': 'application/json', origin: SF_ORIGIN });
  if (opts.cookie) headers.cookie = opts.cookie;
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method, headers, body: opts.json !== undefined ? JSON.stringify(opts.json) : undefined, redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  const token = /fk_customer_session=([^;]+)/.exec(res.headers.get('set-cookie') ?? '')?.[1];
  return { status: res.status, body, cookie: token ? `fk_customer_session=${token}` : undefined };
}

before(async () => { ({ cookie: admin } = await loginAs('ADMIN')); });
after(() => prisma.$disconnect());

describe('product reviews (verified purchase, moderated)', () => {
  test('only customers who received the product can review; published after approval; ratings are real', async () => {
    const product = (await call('/api/products', { cookie: admin, json: { name: `Review Kettle ${uid()}`, priceAmount: '20000', status: 'ACTIVE', stockQuantity: 5 } })).body.data;
    const email = `rev-${uid()}@example.test`;
    const cookie = (await sf('/api/account/register', { json: { firstName: 'Chioma', lastName: 'Eze', email, password: 'review-pass-123' } })).cookie!;
    const review = { productId: product.id, rating: 4, title: 'Lovely kettle', body: 'Boils quickly and looks great on the counter.' };

    assert.equal((await sf(`/api/reviews/eligibility?productId=${product.id}`)).body.data.reason, 'signin');
    assert.equal((await sf('/api/reviews', { json: review })).status, 401);
    assert.equal((await sf(`/api/reviews/eligibility?productId=${product.id}`, { cookie })).body.data.reason, 'not_purchased');
    assert.equal((await sf('/api/reviews', { json: review, cookie })).status, 403);

    const placed = await sf('/api/checkout', { cookie, json: {
      idempotencyKey: randomUUID(), email, firstName: 'Chioma', lastName: 'Eze', phone: '+2348012345678', acceptTerms: true,
      address: { fullName: 'Chioma Eze', phone: '+2348012345678', line1: '1 Road', city: 'Kubwa', state: 'Federal Capital Territory', country: 'Nigeria' },
      items: [{ productId: product.id, quantity: 1 }],
    } });
    assert.equal(placed.status, 201);
    assert.equal((await sf('/api/reviews', { json: review, cookie })).status, 403, 'a pending (undelivered) order is not enough');
    // Test fixture: payment confirmation is not enabled in the Admin Portal, so the delivered state is set directly.
    await prisma.order.update({ where: { orderNumber: placed.body.data.orderNumber }, data: { status: 'DELIVERED' } });

    assert.equal((await sf(`/api/reviews/eligibility?productId=${product.id}`, { cookie })).body.data.eligible, true);
    assert.equal((await sf('/api/reviews', { json: { ...review, rating: 6 }, cookie })).status, 400);
    assert.equal((await sf('/api/reviews', { json: { ...review, body: 'short' }, cookie })).status, 400);
    const created = await sf('/api/reviews', { json: review, cookie });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.status, 'PENDING');
    assert.equal((await sf('/api/reviews', { json: review, cookie })).status, 409, 'one review per product');

    const page1 = await sf(`/products/${product.slug}`);
    assert.doesNotMatch(page1.body, /Lovely kettle/, 'not shown before approval');
    assert.match(page1.body, /No reviews yet/);

    const { cookie: finance } = await loginAs('FINANCE_MANAGER');
    assert.equal((await call('/api/reviews', { cookie: finance })).status, 403);
    const { cookie: support } = await loginAs('SUPPORT_STAFF');
    const list = await call('/api/reviews?status=PENDING', { cookie: support });
    const row = list.body.data.items.find((r: { productId: string }) => r.productId === product.id);
    assert.ok(row);
    assert.equal(row.displayName, 'Chioma E.');
    assert.equal((await call(`/api/reviews/${row.id}/moderate`, { cookie: support, json: { status: 'APPROVED' } })).status, 200);

    const page2 = await sf(`/products/${product.slug}`);
    assert.match(page2.body, /Lovely kettle/);
    assert.match(page2.body, /Chioma E\./);
    assert.doesNotMatch(page2.body, new RegExp(email), 'customer email never shown');
    const ld = JSON.parse(/<script type="application\/ld\+json">(.*?)<\/script>/.exec(page2.body)![1]);
    assert.deepEqual([ld.aggregateRating.ratingValue, ld.aggregateRating.reviewCount], [4, 1]);

    await call(`/api/reviews/${row.id}/moderate`, { cookie: admin, json: { status: 'REJECTED', note: 'test' } });
    assert.doesNotMatch((await sf(`/products/${product.slug}`)).body, /Lovely kettle/);
    const audit = await prisma.adminAuditLog.findMany({ where: { entityType: 'Review', entityId: row.id } });
    assert.deepEqual(audit.map((a) => a.action).sort(), ['review.approved', 'review.rejected']);
    assert.equal((await call('/reviews', { cookie: support })).status, 200);
  });
});
