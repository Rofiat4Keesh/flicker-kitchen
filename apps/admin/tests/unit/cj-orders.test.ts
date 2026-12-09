import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { approvalBlock, cjOrderMode, cjShippingFields, cjSupplierPaymentsEnabled } from '../../src/server/cj-orders';

const saved = { ...process.env };
afterEach(() => {
  for (const k of ['CJ_API_KEY', 'CJ_ORDER_MODE', 'CJ_SHIP_TO', 'CJ_SUPPLIER_PAYMENTS', 'PAYMENTS_ALLOW_TEST_DISPATCH']) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

const paidTest = { status: 'PAID' as const, paymentStatus: 'SUCCESSFUL' as const, paymentTestMode: true, contactPhone: '+2348000000000', shippingAddress: { fullName: 'A B', line1: '1 Road', city: 'Lagos', country: 'NG' } };

test('CJ order mode defaults to sandbox; only an explicit "live" places real orders; supplier payments default off', () => {
  delete process.env.CJ_ORDER_MODE;
  delete process.env.CJ_SUPPLIER_PAYMENTS;
  assert.equal(cjOrderMode(), 'sandbox');
  process.env.CJ_ORDER_MODE = 'production';
  assert.equal(cjOrderMode(), 'sandbox');
  process.env.CJ_ORDER_MODE = 'LIVE';
  assert.equal(cjOrderMode(), 'live');
  assert.equal(cjSupplierPaymentsEnabled(), false);
  process.env.CJ_SUPPLIER_PAYMENTS = '1';
  assert.equal(cjSupplierPaymentsEnabled(), false);
  process.env.CJ_SUPPLIER_PAYMENTS = 'true';
  assert.equal(cjSupplierPaymentsEnabled(), true);
});

test('approval rules: paid only, CJ connected, ship to customer, complete address; live mode refuses TEST payments', () => {
  process.env.CJ_API_KEY = 'k';
  delete process.env.CJ_ORDER_MODE;
  delete process.env.CJ_SHIP_TO;
  delete process.env.PAYMENTS_ALLOW_TEST_DISPATCH;
  assert.equal(approvalBlock(paidTest, 1), null, 'sandbox accepts a test payment');
  assert.match(approvalBlock({ ...paidTest, paymentStatus: 'UNPAID' }, 1)!, /Only paid orders/);
  assert.match(approvalBlock({ ...paidTest, status: 'CANCELLED' }, 1)!, /Cancelled/);
  assert.match(approvalBlock(paidTest, 0)!, /no CJdropshipping products/);
  assert.match(approvalBlock({ ...paidTest, contactPhone: null }, 1)!, /incomplete \(phone\)/);
  process.env.CJ_SHIP_TO = 'store';
  assert.match(approvalBlock(paidTest, 1)!, /CJ_SHIP_TO=customer/);
  process.env.CJ_SHIP_TO = 'customer';
  process.env.CJ_ORDER_MODE = 'live';
  assert.match(approvalBlock(paidTest, 1)!, /live mode/);
  assert.equal(approvalBlock({ ...paidTest, paymentTestMode: false }, 1), null);
  delete process.env.CJ_API_KEY;
  assert.match(approvalBlock({ ...paidTest, paymentTestMode: false }, 1)!, /not connected/);
});

test('CJ shipping fields come from the customer\'s delivery address (direct to customer)', () => {
  const f = cjShippingFields({ contactPhone: '+44 1', contactEmail: 'c@flicker.test', contactName: 'Contact', shippingAddress: { fullName: 'Grace H', line1: '1 St', line2: '', city: 'Leeds', postalCode: 'LS1', country: 'gb' } });
  assert.equal(f.shippingCountryCode, 'GB');
  assert.equal(f.shippingCountry, 'United Kingdom');
  assert.equal(f.shippingProvince, 'Leeds', 'falls back to the city when there is no state');
  assert.equal(f.shippingAddress2, undefined);
  assert.equal(f.shippingCustomerName, 'Grace H');
  assert.equal(f.email, 'c@flicker.test');
});
