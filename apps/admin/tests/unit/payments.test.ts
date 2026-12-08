import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { dispatchBlockReason, paymentConfig, toKobo, validWebhookSignature } from '@flicker/db/payments';

test('payments: only Paystack TEST keys enable payments; live keys are refused', () => {
  assert.deepEqual(paymentConfig({}), { enabled: false, reason: 'NOT_CONFIGURED' });
  assert.deepEqual(paymentConfig({ PAYSTACK_SECRET_KEY: 'sk_live_abc123' }), { enabled: false, reason: 'LIVE_KEY_REFUSED' });
  assert.deepEqual(paymentConfig({ PAYSTACK_SECRET_KEY: 'pk_test_abc' }), { enabled: false, reason: 'INVALID_KEY' });
  const cfg = paymentConfig({ PAYSTACK_SECRET_KEY: 'sk_test_abc123' });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.enabled && cfg.baseUrl, 'https://api.paystack.co');
});

test('payments: dispatch needs a verified payment; test-mode payments only with the staging flag', () => {
  assert.match(dispatchBlockReason({ paymentStatus: 'UNPAID', paymentTestMode: false }, {})!, /payment is confirmed/);
  assert.match(dispatchBlockReason({ paymentStatus: 'PENDING', paymentTestMode: false }, {})!, /payment is confirmed/);
  assert.match(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: true }, {})!, /test mode/);
  assert.equal(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: true }, { PAYMENTS_ALLOW_TEST_DISPATCH: 'true' }), null);
  assert.equal(dispatchBlockReason({ paymentStatus: 'SUCCESSFUL', paymentTestMode: false }, {}), null);
});

test('payments: exact kobo conversion and webhook signature check', () => {
  assert.equal(toKobo('16500.00'), 1650000);
  assert.equal(toKobo('0.5'), 50);
  assert.equal(toKobo(4000), 400000);
  assert.throws(() => toKobo('-1'));
  const body = '{"event":"charge.success"}';
  const sig = createHmac('sha512', 'sk_test_x').update(body).digest('hex');
  assert.equal(validWebhookSignature('sk_test_x', body, sig), true);
  assert.equal(validWebhookSignature('sk_test_y', body, sig), false);
  assert.equal(validWebhookSignature('sk_test_x', body + ' ', sig), false);
  assert.equal(validWebhookSignature('sk_test_x', body, null), false);
});
