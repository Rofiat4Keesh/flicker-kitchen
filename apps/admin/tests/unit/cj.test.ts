import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cjBaseUrl, cjSellingPriceNgn, plainText } from '../../src/server/cj';

test('CJ selling price: USD cost + markup, converted to naira, rounded up to the whole naira', () => {
  assert.equal(cjSellingPriceNgn(10, 10, 1500), 16500);
  assert.equal(cjSellingPriceNgn(9.5, 10, 1450), 15153); // 9.5 × 1.1 × 1450 = 15152.5 → 15153
  assert.equal(cjSellingPriceNgn(58.09, 10, 1400.25), 89475); // 89474.57 → 89475
  assert.equal(cjSellingPriceNgn(3.33, 0, 1000), 3330);
  // Never below cost + markup.
  for (const [c, m, r] of [[1.01, 10, 1399.99], [0.07, 10, 1500], [123.45, 12.5, 1601.3]] as const) assert.ok(cjSellingPriceNgn(c, m, r) >= c * (1 + m / 100) * r - 1e-6);
  assert.throws(() => cjSellingPriceNgn(0, 10, 1500));
  assert.throws(() => cjSellingPriceNgn(5, 10, 0));
});

test('CJ descriptions become plain text without scripts or markup', () => {
  assert.equal(plainText('<p>Non-stick <b>pan</b></p><script>alert(1)</script><ul><li>28 cm</li><li>Gas &amp; induction</li></ul>'), 'Non-stick pan\n28 cm\nGas & induction');
  assert.equal(plainText(null), '');
});

test('CJ base URL accepts only the official host or a local mock', () => {
  const prev = process.env.CJ_API_BASE_URL;
  try {
    delete process.env.CJ_API_BASE_URL;
    assert.equal(cjBaseUrl(), 'https://developers.cjdropshipping.com/api2.0/v1');
    process.env.CJ_API_BASE_URL = 'http://127.0.0.1:3197/api2.0/v1/';
    assert.equal(cjBaseUrl(), 'http://127.0.0.1:3197/api2.0/v1');
    process.env.CJ_API_BASE_URL = 'https://evil.example/api2.0/v1';
    assert.throws(() => cjBaseUrl());
  } finally {
    if (prev === undefined) delete process.env.CJ_API_BASE_URL; else process.env.CJ_API_BASE_URL = prev;
  }
});
