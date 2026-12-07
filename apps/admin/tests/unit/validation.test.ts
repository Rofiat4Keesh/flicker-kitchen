import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adminUserCreateInput, emailSchema, productInput, slugify, stockAdjustInput } from '../../src/lib/validation';

test('emails are trimmed and lower-cased', () => {
  assert.equal(emailSchema.parse('  Owner@Flicker.TEST '), 'owner@flicker.test');
  assert.equal(emailSchema.safeParse('not-an-email').success, false);
});

test('product input normalises money and empty strings', () => {
  const p = productInput.parse({ name: ' Kettle ', priceAmount: '42,500.50', compareAtAmount: '', sku: '  ', stockQuantity: '7' });
  assert.equal(p.name, 'Kettle');
  assert.equal(p.priceAmount, '42500.50');
  assert.equal(p.compareAtAmount, null);
  assert.equal(p.sku, null);
  assert.equal(p.stockQuantity, 7);
  assert.equal(p.status, 'DRAFT');
});

test('product input rejects bad values', () => {
  const bad = [
    { name: '', priceAmount: '10' },
    { name: 'x', priceAmount: '-1' },
    { name: 'x', priceAmount: '1.234' },
    { name: 'x', priceAmount: '12345678901' },
    { name: 'x', priceAmount: '10', compareAtAmount: '5' },
    { name: 'x', priceAmount: '10', status: 'DELETED' },
    { name: 'x', priceAmount: '10', stockQuantity: -1 },
    { name: 'x', priceAmount: '10', slug: 'Bad Slug!' },
  ];
  for (const b of bad) assert.equal(productInput.safeParse(b).success, false, JSON.stringify(b));
});

test('slugify', () => {
  assert.equal(slugify('Cookware & Bakeware'), 'cookware-and-bakeware');
  assert.equal(slugify('  Crème Brûlée Dish!! '), 'creme-brulee-dish');
});

test('admin passwords need at least 12 characters', () => {
  assert.equal(adminUserCreateInput.safeParse({ email: 'a@b.co', name: 'A', role: 'ADMIN', password: 'short' }).success, false);
  assert.equal(adminUserCreateInput.safeParse({ email: 'a@b.co', name: 'A', role: 'ADMIN', password: 'long-enough-pass' }).success, true);
  assert.equal(adminUserCreateInput.safeParse({ email: 'a@b.co', name: 'A', role: 'ROOT', password: 'long-enough-pass' }).success, false);
});

test('stock adjustments must be whole, non-negative numbers', () => {
  assert.equal(stockAdjustInput.safeParse({ mode: 'increment', quantity: 1.5 }).success, false);
  assert.equal(stockAdjustInput.safeParse({ mode: 'decrement', quantity: -2 }).success, false);
  assert.equal(stockAdjustInput.safeParse({ mode: 'steal', quantity: 1 }).success, false);
  assert.deepEqual(stockAdjustInput.parse({ mode: 'set', quantity: '4' }), { mode: 'set', quantity: 4 });
});
