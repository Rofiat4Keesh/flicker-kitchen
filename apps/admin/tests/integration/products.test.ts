import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, storefront, uid } from './helpers';

let cookie: string;
before(async () => {
  ({ cookie } = await loginAs('ADMIN'));
});
after(() => prisma.$disconnect());

const baseProduct = (name: string, categoryId?: string) => ({
  name,
  slug: '',
  shortDescription: 'A sturdy enamel pot.',
  description: 'Long description.',
  sku: `SKU-${uid()}`,
  priceAmount: '42500',
  priceCurrency: 'NGN',
  compareAtAmount: '50000.50',
  status: 'DRAFT',
  isFeatured: true,
  isNewArrival: true,
  stockQuantity: 12,
  supplierName: 'Secret Supplier Ltd',
  supplierSku: `SUP-${uid()}`,
  categoryId: categoryId ?? '',
});

describe('categories CRUD', () => {
  test('create, update, refuse delete while in use, delete when empty', async () => {
    const name = `Cookware ${uid()}`;
    const created = await call('/api/categories', { cookie, json: { name, description: 'Pots & pans', isActive: true } });
    assert.equal(created.status, 201);
    assert.match(created.body.data.slug, /^cookware-[0-9a-f]{8}$/);
    const id = created.body.data.id;
    const dup = await call('/api/categories', { cookie, json: { name: 'Other', slug: created.body.data.slug } });
    assert.equal(dup.status, 409);
    const upd = await call(`/api/categories/${id}`, { cookie, method: 'PATCH', json: { name: `${name} & Bakeware`, slug: created.body.data.slug, isActive: false } });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.isActive, false);
    const bad = await call('/api/categories', { cookie, json: { name: 'X', imageUrl: 'javascript:alert(1)' } });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.fieldErrors.imageUrl);

    const p = await call('/api/products', { cookie, json: baseProduct(`In use ${uid()}`, id) });
    assert.equal(p.status, 201);
    assert.equal((await call(`/api/categories/${id}`, { cookie, method: 'DELETE' })).status, 409);
    assert.equal((await call(`/api/products/${p.body.data.id}`, { cookie, method: 'DELETE' })).status, 200);
    assert.equal((await call(`/api/categories/${id}`, { cookie, method: 'DELETE' })).status, 200);
    assert.equal((await call(`/api/categories/${id}`, { cookie })).status, 404);
    const actions = (await prisma.adminAuditLog.findMany({ where: { entityType: 'Category', entityId: id }, select: { action: true } })).map((a) => a.action).sort();
    assert.deepEqual(actions, ['category.create', 'category.delete', 'category.update'], 'category changes are audited');
    assert.equal((await call(`/categories/${id}`, { cookie })).status, 404);
  });
});

describe('products CRUD and storefront visibility', () => {
  test('full lifecycle: create draft → edit → activate (visible in shop, no supplier data) → archive (hidden) → delete', async () => {
    const cat = await call('/api/categories', { cookie, json: { name: `Dining ${uid()}` } });
    const name = `Enamel Casserole ${uid()}`;
    const created = await call('/api/products', { cookie, json: baseProduct(name, cat.body.data.id) });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.id;
    const got = await call(`/api/products/${id}`, { cookie });
    assert.equal(got.status, 200);
    assert.equal(got.body.data.slug, name.toLowerCase().replace(/ /g, '-'));
    assert.equal(got.body.data.priceAmount, '42500');
    assert.equal(got.body.data.compareAtAmount, '50000.5');
    assert.equal(got.body.data.supplierName, 'Secret Supplier Ltd', 'admins see supplier fields');
    assert.equal(got.body.data.category.id, cat.body.data.id);

    // Draft is not in the shop.
    let api = await (await storefront('/api/products')).json();
    assert.equal(api.data.some((p: any) => p.id === id), false);

    const edited = await call(`/api/products/${id}`, { cookie, method: 'PATCH', json: { ...baseProduct(`${name} Deluxe`, cat.body.data.id), slug: got.body.data.slug, sku: got.body.data.sku, status: 'ACTIVE', priceAmount: '39999.99' } });
    assert.equal(edited.status, 200, JSON.stringify(edited.body));
    assert.equal(edited.body.data.status, 'ACTIVE');

    api = await (await storefront('/api/products')).json();
    const pub = api.data.find((p: any) => p.id === id);
    assert.ok(pub, 'active product appears in storefront API');
    assert.equal(pub.name, `${name} Deluxe`);
    assert.equal(pub.priceAmount, '39999.99');
    for (const secret of ['supplierName', 'supplierSku', 'stockQuantity']) assert.equal(secret in pub, false, `${secret} must not be public`);
    const shopHtml = await (await storefront('/shop')).text();
    assert.ok(shopHtml.includes(`${name} Deluxe`), 'shop page shows the product');
    assert.doesNotMatch(shopHtml, /Secret Supplier Ltd/);
    const homeHtml = await (await storefront('/')).text();
    assert.ok(homeHtml.includes(`${name} Deluxe`), 'featured product shows on the home page');

    assert.equal((await call(`/api/products/${id}`, { cookie, method: 'PATCH', json: { ...baseProduct(`${name} Deluxe`), slug: got.body.data.slug, sku: got.body.data.sku, status: 'ARCHIVED' } })).status, 200);
    api = await (await storefront('/api/products')).json();
    assert.equal(api.data.some((p: any) => p.id === id), false, 'archived product is hidden');

    assert.equal((await call(`/api/products/${id}`, { cookie, method: 'DELETE' })).status, 200);
    assert.equal((await call(`/api/products/${id}`, { cookie })).status, 404);
    assert.equal(await prisma.product.count({ where: { id } }), 0);
  });

  test('validation errors are returned per field; duplicates give 409', async () => {
    const bad = await call('/api/products', { cookie, json: { name: '', priceAmount: 'abc', status: 'GONE', categoryId: 'does-not-exist' } });
    assert.equal(bad.status, 400);
    for (const f of ['name', 'priceAmount', 'status']) assert.ok(bad.body.fieldErrors[f], f);
    const badCat = await call('/api/products', { cookie, json: { ...baseProduct(`X ${uid()}`), categoryId: 'does-not-exist' } });
    assert.equal(badCat.status, 400);
    assert.ok(badCat.body.fieldErrors.categoryId);
    const a = await call('/api/products', { cookie, json: baseProduct(`Dup ${uid()}`) });
    const dup = await call('/api/products', { cookie, json: { ...baseProduct('Other'), slug: a.body.data.slug } });
    assert.equal(dup.status, 409);
    const dupSku = await call('/api/products', { cookie, json: { ...baseProduct(`Other ${uid()}`), sku: a.body.data.sku } });
    assert.equal(dupSku.status, 409);
    // The same supplier item cannot be listed twice; another supplier may use the same code.
    const dupSupplier = await call('/api/products', { cookie, json: { ...baseProduct(`Other ${uid()}`), supplierSku: a.body.data.supplierSku } });
    assert.equal(dupSupplier.status, 409);
    assert.ok(dupSupplier.body.fieldErrors.supplierSku);
    const otherSupplier = await call('/api/products', { cookie, json: { ...baseProduct(`Other ${uid()}`), supplierName: 'Another Supplier', supplierSku: a.body.data.supplierSku } });
    assert.equal(otherSupplier.status, 201, JSON.stringify(otherSupplier.body));
    assert.equal((await call('/api/products', { cookie, method: 'POST', origin: undefined, form: new FormData() })).status, 415);
  });

  test('products that were ordered cannot be deleted (archive instead)', async () => {
    const p = await call('/api/products', { cookie, json: baseProduct(`Ordered ${uid()}`) });
    await prisma.order.create({
      data: {
        orderNumber: `FK-IT-${uid()}`, subtotal: '42500', total: '42500', shippingAddress: { city: 'Abuja' },
        items: { create: { productId: p.body.data.id, productName: 'Ordered', unitPrice: '42500', quantity: 1, lineTotal: '42500' } },
      },
    });
    const del = await call(`/api/products/${p.body.data.id}`, { cookie, method: 'DELETE' });
    assert.equal(del.status, 409);
    assert.match(del.body.error, /Archived/);
  });

  test('list, search and filter', async () => {
    const tag = uid();
    await call('/api/products', { cookie, json: { ...baseProduct(`Findme ${tag} A`), status: 'ACTIVE' } });
    await call('/api/products', { cookie, json: { ...baseProduct(`Findme ${tag} B`), status: 'DRAFT' } });
    const all = await call(`/api/products?q=${tag}`, { cookie });
    assert.equal(all.body.data.total, 2);
    const active = await call(`/api/products?q=${tag}&status=ACTIVE`, { cookie });
    assert.equal(active.body.data.total, 1);
    const page = await call(`/products?q=${tag}`, { cookie });
    assert.equal(page.status, 200);
    assert.ok(page.body.includes(`Findme ${tag} A`));
  });
});

describe('inventory', () => {
  test('increment, decrement (never below zero), set and low-stock filter', async () => {
    const p = await call('/api/products', { cookie, json: { ...baseProduct(`Stocked ${uid()}`), stockQuantity: 10 } });
    const id = p.body.data.id;
    const inc = await call(`/api/inventory/${id}`, { cookie, json: { mode: 'increment', quantity: 5 } });
    assert.deepEqual([inc.status, inc.body.data.stockQuantity], [200, 15]);
    const dec = await call(`/api/inventory/${id}`, { cookie, json: { mode: 'decrement', quantity: 12 } });
    assert.deepEqual([dec.status, dec.body.data.stockQuantity], [200, 3]);
    const over = await call(`/api/inventory/${id}`, { cookie, json: { mode: 'decrement', quantity: 4 } });
    assert.equal(over.status, 409);
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id } })).stockQuantity, 3);
    const low = await call('/api/inventory?lowStock=1', { cookie });
    assert.ok(low.body.data.items.some((i: any) => i.id === id), 'stock 3 ≤ threshold 5 is low');
    const set = await call(`/api/inventory/${id}`, { cookie, json: { mode: 'set', quantity: 40 } });
    assert.deepEqual([set.status, set.body.data.stockQuantity], [200, 40]);
    const low2 = await call('/api/inventory?lowStock=1', { cookie });
    assert.equal(low2.body.data.items.some((i: any) => i.id === id), false);
    assert.equal((await call(`/api/inventory/${id}`, { cookie, json: { mode: 'set', quantity: -1 } })).status, 400);
    assert.equal((await call('/api/inventory/nope', { cookie, json: { mode: 'set', quantity: 1 } })).status, 404);
    const page = await call('/inventory?lowStock=1', { cookie });
    assert.equal(page.status, 200);
  });
});
