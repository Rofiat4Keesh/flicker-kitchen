import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkoutScriptUrl, dispatchBlockReason, initiateCheckout, mpgsOutcome, paymentConfig, retrieveOrder, toKobo, toMajor, validNotificationSecret, validOrderId, type MpgsConfig } from '@flicker/db/payments';

const creds = { MPGS_MERCHANT_ID: 'TESTFLICKER01', MPGS_API_PASSWORD: 'not-a-real-password' };

test('payments: MPGS only; TEST merchants run in test mode, live merchants need the bank gateway; foreign gateways refused', () => {
  assert.deepEqual(paymentConfig({}), { enabled: false, reason: 'NOT_CONFIGURED' });
  assert.deepEqual(paymentConfig({ MPGS_MERCHANT_ID: 'TESTFLICKER01' }), { enabled: false, reason: 'NOT_CONFIGURED' });
  // A live merchant without the bank's gateway address is refused (never sent to the test gateway).
  assert.equal((paymentConfig({ ...creds, MPGS_MERCHANT_ID: 'FLICKER01' }) as { reason: string }).reason, 'INVALID_CONFIG');
  const live = paymentConfig({ ...creds, MPGS_MERCHANT_ID: 'FLICKER01', MPGS_GATEWAY_URL: 'https://ap-gateway.mastercard.com' });
  assert.ok(live.enabled);
  assert.deepEqual([live.testMode, live.gatewayUrl, live.merchantId], [false, 'https://ap-gateway.mastercard.com', 'FLICKER01']);
  assert.equal((paymentConfig({ ...creds, MPGS_MERCHANT_ID: 'FLICKER01', MPGS_GATEWAY_URL: 'https://evil.example' }) as { reason: string }).reason, 'INVALID_CONFIG');
  assert.equal((paymentConfig({ ...creds, MPGS_MERCHANT_ID: 'TEST FLICKER' }) as { reason: string }).reason, 'INVALID_CONFIG');
  for (const url of ['http://test-gateway.mastercard.com', 'https://evil.example', 'https://mastercard.com.evil.example', 'https://test-gateway.mastercard.com/api', 'https://u:p@test-gateway.mastercard.com']) {
    assert.equal((paymentConfig({ ...creds, MPGS_GATEWAY_URL: url }) as { reason: string }).reason, 'INVALID_CONFIG', url);
  }
  assert.equal((paymentConfig({ ...creds, MPGS_API_VERSION: 'latest' }) as { reason: string }).reason, 'INVALID_CONFIG');
  const cfg = paymentConfig(creds);
  assert.ok(cfg.enabled);
  assert.deepEqual([cfg.provider, cfg.testMode, cfg.gatewayUrl, cfg.apiVersion, cfg.notificationSecret], ['MPGS', true, 'https://test-gateway.mastercard.com', '100', null]);
  assert.equal(checkoutScriptUrl(cfg), 'https://test-gateway.mastercard.com/static/checkout/checkout.min.js');
  assert.ok(paymentConfig({ ...creds, MPGS_GATEWAY_URL: 'https://ap-gateway.mastercard.com/' }).enabled, 'regional Mastercard gateways allowed');
  assert.ok(paymentConfig({ ...creds, MPGS_GATEWAY_URL: 'http://127.0.0.1:3198' }).enabled, 'local mock for tests');
});

test('payments: dispatch needs a verified payment; test-mode payments only with the staging flag', () => {
  assert.match(dispatchBlockReason({ paymentStatus: 'UNPAID', paymentTestMode: false }, {})!, /payment is confirmed/);
  assert.match(dispatchBlockReason({ paymentStatus: 'PENDING', paymentTestMode: false }, {})!, /payment is confirmed/);
  assert.match(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: true }, {})!, /test mode/);
  assert.equal(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: true }, { PAYMENTS_ALLOW_TEST_DISPATCH: 'true' }), null);
  assert.equal(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: false }, {}), null);
});

test('payments: amounts, order IDs, notification secret and the outcome of a retrieved order', () => {
  assert.equal(toKobo('16500.00'), 1650000);
  assert.equal(toKobo('0.5'), 50);
  assert.throws(() => toKobo('-1'));
  assert.deepEqual([toMajor(1650000), toMajor(5), toMajor(1050)], ['16500.00', '0.05', '10.50']);
  assert.throws(() => toMajor(1.5));
  assert.ok(validOrderId('FK-20261208-ABCD-1A2B3C4D'));
  assert.ok(!validOrderId('x'.repeat(41)));
  assert.ok(!validOrderId('../order'));
  assert.equal(validNotificationSecret('s3cret', 's3cret'), true);
  assert.equal(validNotificationSecret('s3cret', 's3cret '), false);
  assert.equal(validNotificationSecret('s3cret', null), false);
  assert.equal(validNotificationSecret(null, 'anything'), false);
  const exp = { orderId: 'FK-1-AB', amountMinor: 1650000 };
  const captured = { id: 'FK-1-AB', status: 'CAPTURED', result: 'SUCCESS', amount: 16500, currency: 'NGN', totalCapturedAmount: 16500 };
  assert.equal(mpgsOutcome(captured, exp), 'PAID');
  assert.equal(mpgsOutcome({ ...captured, amount: 165, totalCapturedAmount: 165 }, exp), 'MISMATCH');
  assert.equal(mpgsOutcome({ ...captured, currency: 'USD' }, exp), 'MISMATCH');
  assert.equal(mpgsOutcome({ ...captured, id: 'OTHER' }, exp), 'MISMATCH');
  assert.equal(mpgsOutcome({ ...captured, totalCapturedAmount: 100 }, exp), 'MISMATCH', 'partial capture is not paid');
  assert.equal(mpgsOutcome({ ...captured, status: 'FAILED', result: 'FAILURE' }, exp), 'FAILED');
  assert.equal(mpgsOutcome({ ...captured, status: 'CANCELLED' }, exp), 'FAILED');
  assert.equal(mpgsOutcome({ ...captured, status: 'AUTHORIZED' }, exp), 'PENDING', 'authorised but not captured is not paid');
  assert.equal(mpgsOutcome({ id: 'FK-1-AB', result: 'PENDING' }, exp), 'PENDING');
});

test('payments: MPGS requests use merchant Basic auth, INITIATE_CHECKOUT with NGN amounts, and Retrieve Order', async () => {
  const cfg = paymentConfig({ ...creds, MPGS_GATEWAY_URL: 'http://127.0.0.1:1' }) as MpgsConfig;
  const calls: { url: string; init: RequestInit }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const body = url.endsWith('/session') ? { result: 'SUCCESS', session: { id: 'SESSION0002' }, successIndicator: 'abc123' } : { result: 'SUCCESS', id: 'FK-1-AB', status: 'CAPTURED' };
    return new Response(JSON.stringify(body), { status: 201, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  const s = await initiateCheckout(cfg, { orderId: 'FK-1-AB', amountMinor: 1650050, description: 'FLICKER order FK-1', returnUrl: 'https://shop.test/payments/mpgs/return?ref=FK-1-AB' }, fake);
  assert.deepEqual(s, { sessionId: 'SESSION0002', successIndicator: 'abc123' });
  assert.equal(calls[0].url, 'http://127.0.0.1:1/api/rest/version/100/merchant/TESTFLICKER01/session');
  assert.equal((calls[0].init.headers as Record<string, string>).authorization, `Basic ${Buffer.from('merchant.TESTFLICKER01:not-a-real-password').toString('base64')}`);
  const sent = JSON.parse(String(calls[0].init.body));
  assert.deepEqual([sent.apiOperation, sent.interaction.operation, sent.order.id, sent.order.amount, sent.order.currency], ['INITIATE_CHECKOUT', 'PURCHASE', 'FK-1-AB', '16500.50', 'NGN']);
  await retrieveOrder(cfg, 'FK-1-AB', fake);
  assert.equal(calls[1].url, 'http://127.0.0.1:1/api/rest/version/100/merchant/TESTFLICKER01/order/FK-1-AB');
  assert.equal(calls[1].init.method, 'GET');
  const error = (async () => new Response(JSON.stringify({ result: 'ERROR', error: { cause: 'INVALID_REQUEST', explanation: 'Unknown order' } }), { status: 400 })) as unknown as typeof fetch;
  await assert.rejects(retrieveOrder(cfg, 'FK-1-AB', error), /Unknown order/);
});
