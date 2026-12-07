import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowedNextStatuses, checkTransition } from '../../src/server/order-rules';

test('admins can never set payment statuses', () => {
  assert.match(checkTransition('PENDING', 'PAID', 'UNPAID')!, /verified payment/);
  assert.match(checkTransition('DELIVERED', 'REFUNDED', 'SUCCESSFUL')!, /verified payment/);
});

test('fulfilment flow PAID → PROCESSING → SHIPPED → DELIVERED', () => {
  assert.equal(checkTransition('PAID', 'PROCESSING', 'SUCCESSFUL'), null);
  assert.equal(checkTransition('PROCESSING', 'SHIPPED', 'SUCCESSFUL'), null);
  assert.equal(checkTransition('SHIPPED', 'DELIVERED', 'SUCCESSFUL'), null);
  assert.notEqual(checkTransition('PAID', 'SHIPPED', 'SUCCESSFUL'), null, 'no skipping steps');
  assert.notEqual(checkTransition('PENDING', 'PROCESSING', 'UNPAID'), null, 'unpaid orders cannot be fulfilled');
  assert.notEqual(checkTransition('DELIVERED', 'SHIPPED', 'SUCCESSFUL'), null, 'no going backwards');
});

test('cancellation only for unpaid pending orders', () => {
  assert.equal(checkTransition('PENDING', 'CANCELLED', 'UNPAID'), null);
  assert.equal(checkTransition('PENDING', 'CANCELLED', 'FAILED'), null);
  assert.notEqual(checkTransition('PENDING', 'CANCELLED', 'PENDING'), null);
  assert.notEqual(checkTransition('PENDING', 'CANCELLED', 'SUCCESSFUL'), null);
  assert.deepEqual(allowedNextStatuses('PENDING', 'SUCCESSFUL'), []);
  assert.deepEqual(allowedNextStatuses('PAID', 'SUCCESSFUL'), ['PROCESSING']);
});
