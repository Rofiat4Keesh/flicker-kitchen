import assert from 'node:assert/strict';
import { test } from 'node:test';
import { can, canManageRole, PERMISSION_LABELS, PERMISSIONS, ROLES } from '../../src/lib/auth/permissions';

test('SUPER_ADMIN has every permission and can manage every role', () => {
  for (const p of PERMISSIONS) assert.equal(can('SUPER_ADMIN', p), true, p);
  for (const r of ROLES) assert.equal(canManageRole('SUPER_ADMIN', r), true, r);
});

test('ADMIN runs the business but not system settings, and cannot manage Super Admins or Admins', () => {
  for (const p of ['dashboard:view', 'products:manage', 'categories:manage', 'inventory:manage', 'orders:view', 'orders:update', 'customers:view', 'adminUsers:manage', 'policies:manage'] as const) {
    assert.equal(can('ADMIN', p), true, p);
  }
  assert.equal(can('ADMIN', 'settings:view'), false);
  assert.equal(canManageRole('ADMIN', 'SUPER_ADMIN'), false);
  assert.equal(canManageRole('ADMIN', 'ADMIN'), false);
  for (const r of ['PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'] as const) assert.equal(canManageRole('ADMIN', r), true, r);
});

test('specialist roles only get their own area', () => {
  assert.equal(can('PRODUCT_MANAGER', 'products:manage'), true);
  assert.equal(can('PRODUCT_MANAGER', 'orders:view'), false);
  assert.equal(can('ORDER_MANAGER', 'orders:update'), true);
  assert.equal(can('ORDER_MANAGER', 'products:manage'), false);
  assert.equal(can('FINANCE_MANAGER', 'orders:view'), true);
  assert.equal(can('FINANCE_MANAGER', 'orders:update'), false);
  assert.equal(can('SUPPORT_STAFF', 'customers:view'), true);
  assert.equal(can('SUPPORT_STAFF', 'orders:update'), false);
  for (const r of ['PRODUCT_MANAGER', 'ORDER_MANAGER', 'FINANCE_MANAGER', 'SUPPORT_STAFF'] as const) {
    assert.equal(can(r, 'adminUsers:manage'), false, r);
    assert.equal(can(r, 'settings:view'), false, r);
    assert.equal(canManageRole(r, 'SUPPORT_STAFF'), false, r);
  }
});

test('reports and payments: finance and order managers, not product or support staff', () => {
  for (const r of ['SUPER_ADMIN', 'ADMIN', 'FINANCE_MANAGER', 'ORDER_MANAGER'] as const) {
    assert.equal(can(r, 'reports:view'), true, r);
    assert.equal(can(r, 'payments:view'), true, r);
  }
  for (const r of ['PRODUCT_MANAGER', 'SUPPORT_STAFF'] as const) {
    assert.equal(can(r, 'reports:view'), false, r);
    assert.equal(can(r, 'payments:view'), false, r);
  }
});

test('every permission has a plain-English label for the Access Control page', () => {
  for (const p of PERMISSIONS) assert.ok(PERMISSION_LABELS[p]?.length > 5, p);
});

test('unknown roles get nothing', () => {
  assert.equal(can('HACKER' as never, 'products:manage'), false);
});
