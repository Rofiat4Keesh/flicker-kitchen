import assert from 'node:assert/strict';
import { test } from 'node:test';
import { can, PERMISSIONS } from '../../src/lib/auth/permissions';

test('OWNER has every permission', () => {
  for (const p of PERMISSIONS) assert.equal(can('OWNER', p), true, p);
});

test('STAFF can manage catalogue, inventory and orders but not admin users or settings', () => {
  for (const p of ['dashboard:view', 'products:manage', 'categories:manage', 'inventory:manage', 'orders:view', 'orders:update', 'customers:view'] as const) {
    assert.equal(can('STAFF', p), true, p);
  }
  assert.equal(can('STAFF', 'adminUsers:manage'), false);
  assert.equal(can('STAFF', 'settings:view'), false);
});

test('unknown roles get nothing', () => {
  assert.equal(can('HACKER' as never, 'products:manage'), false);
});
