import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, TURNSTILE_TEST_TOKEN, uid } from './helpers';

/**
 * Product variants (options such as colour, size, type, design, material) across Admin and Storefront,
 * and grouping separate listings into one product only after an admin approves it. Fixtures are created
 * in the disposable test database and clearly named.
 */
const SF_ORIGIN = new URL(STOREFRONT_URL).origin;
let cookie: string;

async function sf(path: string, json?: unknown) {
  const headers: Record<string, string> = { 'x-forwarded-for': `10.7.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`, 'x-turnstile-token': TURNSTILE_TEST_TOKEN };
  if (json !== undefined) { headers['content-type'] = 'application/json'; headers.origin = SF_ORIGIN; }
  const res = await fetch(`${STOREFRONT_URL}${path}`, { method: json !== undefined ? 'POST' : 'GET', headers, body: json !== undefined ? JSON.stringify(json) : undefined, redirect: 'manual' });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* html */ }
  return { status: res.status, body, location: res.headers.get('location') };
}
const checkout = (items: unknown) => sf('/api/checkout', {
  idempotencyKey: randomUUID(), email: `variant-buyer-${uid()}@example.test`, firstName: 'Ada', lastName: 'Obi', phone: '+2348012345678', acceptTerms: true, items,
  address: { fullName: 'Ada Obi', phone: '+234 801 234 5678', line1: '12 Garden Road', city: 'Ikeja', state: 'Lagos', country: 'Nigeria' },
});
const quote = (items: unknown) => sf('/api/cart/quote', { items });
const variantRow = (o: Record<string, unknown>) => ({ priceAmount: '15000', stockQuantity: 4, isActive: true, ...o });

before(async () => {
  ({ cookie } = await loginAs('ADMIN'));
});
after(() => prisma.$disconnect());

describe('product variants: admin management and the shop', () => {
  let productId: string;
  let slug: string;
  let firstId: string;
  let redM: string;
  let blueS: string;
  const sku = `VAR-APRON-${uid()}`;

  test('turning on options makes the product its first variant, keeping its SKU, supplier SKU, price, stock and weight', async () => {
    const created = await call('/api/products', { cookie, json: { name: `Variant Apron ${uid()}`, priceAmount: '12000', status: 'ACTIVE', stockQuantity: 6, sku, supplierName: 'Apron Maker Ltd', supplierSku: `AM-${uid()}`, weightKg: '0.4' } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    ({ id: productId, slug } = created.body.data);
    const supplierSku = created.body.data.supplierSku;
    const support = await loginAs('SUPPORT_STAFF');
    assert.equal((await call(`/api/products/${productId}/variants/options`, { cookie: support.cookie, method: 'PUT', json: { optionNames: ['Colour'] } })).status, 403, 'support staff cannot manage variants');
    const on = await call(`/api/products/${productId}/variants/options`, { cookie, method: 'PUT', json: { optionNames: ['Color', 'Size'], options: { Color: 'Red', Size: 'S' } } });
    assert.equal(on.status, 200, JSON.stringify(on.body));
    const p = await prisma.product.findUniqueOrThrow({ where: { id: productId }, include: { variants: true } });
    assert.deepEqual(p.optionNames, ['Colour', 'Size'], '"Color" is shown as "Colour"');
    assert.equal(p.sku, null);
    assert.equal(p.supplierSku, null);
    assert.equal(p.variants.length, 1);
    const v = p.variants[0];
    firstId = v.id;
    assert.deepEqual([v.sku, v.supplierSku, Number(v.priceAmount), v.stockQuantity, String(v.weightKg)], [sku, supplierSku, 12000, 6, '0.4']);
    assert.deepEqual(v.options, { Colour: 'Red', Size: 'S' });
    assert.equal(p.stockQuantity, 6);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'product.variants.enable', entityId: productId } }));
  });

  test('variants are added with their own price and stock; duplicate options, SKUs and supplier variants are refused', async () => {
    const red = await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'Red', Size: 'M' }, sku: `${sku}-RM`, priceAmount: '13000', stockQuantity: 3, supplierVariantId: `VID-${uid()}` }) });
    assert.equal(red.status, 201, JSON.stringify(red.body));
    redM = red.body.data.id;
    const blue = await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'Blue', Size: 'S' }, sku: `${sku}-BS`, priceAmount: '11000', stockQuantity: 0 }) });
    assert.equal(blue.status, 201, JSON.stringify(blue.body));
    blueS = blue.body.data.id;
    const sameOptions = await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'red', Size: 'm' } }) });
    assert.equal(sameOptions.status, 409, 'the same combination (any letter case) cannot be added twice');
    assert.equal((await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'Green', Size: 'S' }, sku: `${sku}-RM` }) })).status, 409, 'SKU in use');
    const redVid = (await prisma.productVariant.findUniqueOrThrow({ where: { id: redM } })).supplierVariantId;
    const dupVid = await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'Green', Size: 'S' }, supplierVariantId: redVid }) });
    assert.equal(dupVid.status, 409, 'the same supplier variant cannot be listed twice');
    assert.ok(dupVid.body.fieldErrors.supplierVariantId);
    assert.equal((await call(`/api/products/${productId}/variants`, { cookie, json: variantRow({ options: { Colour: 'Green' } }) })).status, 400, 'every option needs a value');
    const p = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    assert.equal(Number(p.priceAmount), 11000, 'product price = lowest variant price');
    assert.equal(p.stockQuantity, 9, 'product stock = total of the variants');
    // Editing a variant's stock records a movement against that variant.
    const upd = await call(`/api/products/${productId}/variants/${blueS}`, { cookie, method: 'PATCH', json: variantRow({ options: { Colour: 'Blue', Size: 'S' }, sku: `${sku}-BS`, priceAmount: '11000', stockQuantity: 2 }) });
    assert.equal(upd.status, 200, JSON.stringify(upd.body));
    assert.ok(await prisma.stockMovement.findFirst({ where: { variantId: blueS, change: 2 } }));
    // The product form no longer changes price or stock of a product with variants.
    const got = (await call(`/api/products/${productId}`, { cookie })).body.data;
    const form = { name: got.name, slug: got.slug, priceAmount: '1', priceCurrency: 'NGN', status: 'ACTIVE', stockQuantity: 999, sku: 'IGNORED', supplierName: 'Apron Maker Ltd', supplierSku: 'IGNORED', weightKg: '0.4' };
    const saved = await call(`/api/products/${productId}`, { cookie, method: 'PATCH', json: form });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const after = await prisma.product.findUniqueOrThrow({ where: { id: productId } });
    assert.deepEqual([Number(after.priceAmount), after.stockQuantity], [11000, 11]);
  });

  test('the shop shows one product with option choices, a "from" price, and each option\'s own price and availability', async () => {
    const list = await (await fetch(`${STOREFRONT_URL}/api/products`)).json();
    const row = list.data.find((x: any) => x.id === productId);
    assert.ok(row, 'listed once');
    assert.equal(list.data.filter((x: any) => x.slug === slug).length, 1);
    const page = await sf(`/products/${slug}`);
    assert.equal(page.status, 200);
    const html = String(page.body).replace(/<!-- -->/g, '');
    assert.match(html, /data-testid="option-Colour"/);
    assert.match(html, /data-testid="option-Size"/);
    for (const v of ['Red', 'Blue', 'S', 'M']) assert.match(html, new RegExp(`>${v}<`));
    assert.doesNotMatch(html, /Apron Maker Ltd/, 'supplier details stay private');
    const chosen = String((await sf(`/products/${slug}?variant=${redM}`)).body).replace(/<!-- -->/g, '');
    assert.match(chosen, /data-testid="variant-price"[\s\S]{0,400}?13,000/, "the chosen option's own price");
    const shop = String((await sf(`/shop?q=${encodeURIComponent('Variant Apron')}`)).body).replace(/<!-- -->/g, '');
    assert.match(shop, /From/);
    assert.match(shop, /data-testid="choose-options"/);
  });

  test('the cart prices each option from the database; a line without an option must choose one', async () => {
    const q = await quote([{ productId, quantity: 1 }, { productId, variantId: redM, quantity: 2 }, { productId, variantId: blueS, quantity: 5 }]);
    assert.equal(q.status, 200, JSON.stringify(q.body));
    const lines = q.body.data.lines;
    const bare = lines.find((l: any) => l.key === productId);
    assert.equal(bare.needsOption, true);
    const red = lines.find((l: any) => l.variantId === redM);
    assert.deepEqual([red.key, red.variantLabel, red.unitPrice, red.lineTotal, red.available], [`${productId}:${redM}`, 'Red / M', 13000, 26000, true]);
    const blue = lines.find((l: any) => l.variantId === blueS);
    assert.equal(blue.available, false, 'only 2 Blue / S in stock');
    const unknown = await quote([{ productId, variantId: 'cl000000000000000000000000', quantity: 1 }]);
    assert.deepEqual(unknown.body.data.removed, [`${productId}:cl000000000000000000000000`]);
  });

  test('checkout needs an option, takes the option\'s price and reduces that option\'s stock only', async () => {
    const none = await checkout([{ productId, quantity: 1 }]);
    assert.equal(none.status, 409, JSON.stringify(none.body));
    assert.match(none.body.error ?? JSON.stringify(none.body), /choose an option/i);
    const tooMany = await checkout([{ productId, variantId: blueS, quantity: 3 }]);
    assert.equal(tooMany.status, 409);
    const ok = await checkout([{ productId, variantId: redM, quantity: 2, priceAmount: '1' }]);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const order = await prisma.order.findUniqueOrThrow({ where: { orderNumber: ok.body.data.orderNumber }, include: { items: true } });
    const item = order.items[0];
    assert.deepEqual([item.variantId, item.variantLabel, item.sku, Number(item.unitPrice)], [redM, 'Red / M', `${sku}-RM`, 13000]);
    assert.match(item.productName, /\(Red \/ M\)$/);
    const [red, first, p] = await Promise.all([prisma.productVariant.findUniqueOrThrow({ where: { id: redM } }), prisma.productVariant.findUniqueOrThrow({ where: { id: firstId } }), prisma.product.findUniqueOrThrow({ where: { id: productId } })]);
    assert.deepEqual([red.stockQuantity, first.stockQuantity, p.stockQuantity], [1, 6, 9]);
    assert.ok(await prisma.stockMovement.findFirst({ where: { orderId: order.id, variantId: redM, change: -2 } }));
    // The admin order page names the option and its SKU.
    const adminPage = String((await call(`/orders/${order.id}`, { cookie })).body).replace(/<!-- -->/g, '');
    assert.match(adminPage, /Red \/ M/);
    assert.match(adminPage, new RegExp(`${sku}-RM`));
    // Cancelling the unpaid order puts the stock back on the same option.
    assert.equal((await call(`/api/orders/${order.id}/status`, { cookie, json: { status: 'CANCELLED' } })).status, 200);
    assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: redM } })).stockQuantity, 3);
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stockQuantity, 11);
  });

  test('inventory adjustments go to one option; a hidden option cannot be bought; an ordered option is hidden, not deleted', async () => {
    assert.equal((await call(`/api/inventory/${productId}`, { cookie, json: { mode: 'increment', quantity: 1 } })).status, 400, 'choose which option to adjust');
    const inc = await call(`/api/inventory/${productId}`, { cookie, json: { mode: 'increment', quantity: 5, variantId: blueS } });
    assert.equal(inc.status, 200, JSON.stringify(inc.body));
    assert.equal((await prisma.productVariant.findUniqueOrThrow({ where: { id: blueS } })).stockQuantity, 7);
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stockQuantity, 16);
    // Remove: Red / M appears in an order, so it is hidden instead.
    const del = await call(`/api/products/${productId}/variants/${redM}`, { cookie, method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(del.body.data.hidden, true);
    const red = await prisma.productVariant.findUniqueOrThrow({ where: { id: redM } });
    assert.equal(red.isActive, false);
    assert.equal((await checkout([{ productId, variantId: redM, quantity: 1 }])).status, 409, 'hidden option cannot be ordered');
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).stockQuantity, 13, 'hidden options do not count');
    // Blue / S has no orders: it is deleted.
    const gone = await call(`/api/products/${productId}/variants/${blueS}`, { cookie, method: 'DELETE' });
    assert.equal(gone.body.data.deleted, true);
    assert.equal(await prisma.productVariant.count({ where: { id: blueS } }), 0);
  });

  test('products without variants keep working exactly as before', async () => {
    const plain = await call('/api/products', { cookie, json: { name: `Plain Ladle ${uid()}`, priceAmount: '2500', status: 'ACTIVE', stockQuantity: 3 } });
    assert.equal(plain.status, 201);
    const q = await quote([{ productId: plain.body.data.id, quantity: 1 }]);
    const line = q.body.data.lines[0];
    assert.deepEqual([line.key, line.variantId, line.needsOption, line.unitPrice], [plain.body.data.id, null, false, 2500]);
    const ok = await checkout([{ productId: plain.body.data.id, quantity: 1 }]);
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal((await prisma.product.findUniqueOrThrow({ where: { id: plain.body.data.id } })).stockQuantity, 2);
  });
});

describe('grouping related listings into one product (admin approval required)', () => {
  const base = `Grouping Kettle ${uid()}`;
  const ids: Record<string, string> = {};
  const vids: Record<string, string> = {};
  let suggestionId: string;

  before(async () => {
    // Legacy fixtures: one CJ product imported earlier as one listing per colour.
    for (const [colour, status, stock] of [['Red', 'ACTIVE', 4], ['Blue', 'ACTIVE', 2], ['Green', 'DRAFT', 7]] as const) {
      vids[colour] = `GVID-${colour}-${uid()}`;
      const p = await prisma.product.create({
        data: {
          name: `${base} – ${colour}`, slug: `grouping-kettle-${colour.toLowerCase()}-${uid()}`, priceAmount: colour === 'Blue' ? '9000' : '9500', priceCurrency: 'NGN', status, stockQuantity: stock,
          sku: `GK-${colour}-${uid()}`, supplierName: 'CJdropshipping', supplierSku: `CJGK${colour}${uid()}`, supplierVariantId: vids[colour], weightKg: '1.1',
          images: { create: { url: `/uploads/products/grouping-${colour.toLowerCase()}.png`, alt: colour, position: 0 } },
        },
      });
      ids[colour] = p.id;
    }
  });

  test('a scan suggests the group without changing anything; only product staff can see and act on it', async () => {
    const support = await loginAs('SUPPORT_STAFF');
    assert.equal((await call('/api/variant-suggestions/scan', { cookie: support.cookie, json: {} })).status, 403);
    const scan = await call('/api/variant-suggestions/scan', { cookie, json: {} });
    assert.equal(scan.status, 200, JSON.stringify(scan.body));
    assert.ok(scan.body.data.added >= 1);
    const s = await prisma.variantGroupSuggestion.findFirstOrThrow({ where: { title: base } });
    suggestionId = s.id;
    assert.equal(s.status, 'PENDING');
    assert.equal(s.source, 'CJ_NAME');
    assert.deepEqual([...s.productIds].sort(), Object.values(ids).sort());
    assert.deepEqual(s.optionNames, ['Colour']);
    const proposal = s.proposal as { productId: string; options: Record<string, string> }[];
    assert.equal(proposal.find((x) => x.productId === ids.Blue)?.options.Colour, 'Blue');
    // Nothing changed in the catalogue.
    assert.equal(await prisma.product.count({ where: { id: { in: Object.values(ids) }, mergedIntoId: null, variants: { none: {} } } }), 3);
    // Scanning again does not suggest the same group twice.
    await call('/api/variant-suggestions/scan', { cookie, json: {} });
    assert.equal(await prisma.variantGroupSuggestion.count({ where: { title: base } }), 1);
    const page = await call('/products/variant-suggestions', { cookie });
    assert.equal(page.status, 200);
    assert.match(String(page.body), new RegExp(base));
    assert.match((await call('/products/variant-suggestions', { cookie: support.cookie })).headers.get('location') ?? '', /forbidden/);
  });

  test('approving makes one product whose options keep each listing\'s SKU, CJ mapping, price, stock, weight and photo', async () => {
    const s = await prisma.variantGroupSuggestion.findUniqueOrThrow({ where: { id: suggestionId } });
    const proposal = (s.proposal as { productId: string; options: Record<string, string> }[]);
    const pm = await loginAs('PRODUCT_MANAGER');
    const dup = await call(`/api/variant-suggestions/${suggestionId}`, { cookie: pm.cookie, json: { action: 'approve', title: base, parentProductId: ids.Red, optionNames: ['Colour'], proposal: proposal.map((x) => ({ ...x, options: { Colour: 'Same' } })) } });
    assert.equal(dup.status, 409, 'two listings cannot get the same option');
    const before = await prisma.product.findMany({ where: { id: { in: Object.values(ids) } } });
    const res = await call(`/api/variant-suggestions/${suggestionId}`, { cookie: pm.cookie, json: { action: 'approve', title: base, parentProductId: ids.Red, optionNames: ['Colour'], proposal } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const parent = await prisma.product.findUniqueOrThrow({ where: { id: ids.Red }, include: { variants: { orderBy: { position: 'asc' }, include: { image: true } }, images: true } });
    assert.equal(parent.name, base);
    assert.equal(parent.status, 'ACTIVE');
    assert.deepEqual(parent.optionNames, ['Colour']);
    assert.equal(parent.variants.length, 3);
    for (const colour of ['Red', 'Blue', 'Green']) {
      const old = before.find((p) => p.id === ids[colour])!;
      const v = parent.variants.find((x) => (x.options as Record<string, string>).Colour === colour)!;
      assert.ok(v, colour);
      assert.deepEqual([v.sku, v.supplierSku, v.supplierVariantId, Number(v.priceAmount), v.stockQuantity, String(v.weightKg)], [old.sku, old.supplierSku, old.supplierVariantId, Number(old.priceAmount), old.stockQuantity, '1.1'], `${colour} keeps its own details`);
      assert.equal(v.image?.url, `/uploads/products/grouping-${colour.toLowerCase()}.png`, `${colour} keeps its photo`);
      assert.equal(v.isActive, colour !== 'Green', 'an option from a draft listing stays hidden');
      assert.equal(v.sourceProductId, colour === 'Red' ? null : ids[colour]);
    }
    assert.equal(Number(parent.priceAmount), 9000);
    assert.equal(parent.stockQuantity, 6, 'Red 4 + Blue 2 (Green is hidden)');
    for (const colour of ['Blue', 'Green']) {
      const m = await prisma.product.findUniqueOrThrow({ where: { id: ids[colour] } });
      assert.deepEqual([m.status, m.mergedIntoId, m.stockQuantity, m.sku], ['ARCHIVED', ids.Red, 0, null]);
      assert.equal(m.supplierVariantId, vids[colour], 'the old listing keeps its own CJ record');
    }
    const updated = await prisma.variantGroupSuggestion.findUniqueOrThrow({ where: { id: suggestionId } });
    assert.deepEqual([updated.status, updated.reviewedByName, updated.parentProductId], ['APPROVED', pm.user.name, ids.Red]);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { action: 'product.variants.group', entityId: ids.Red } }));
    // No duplicate listings remain in the shop: the old Blue page redirects to the Blue option.
    const blueSlug = before.find((p) => p.id === ids.Blue)!.slug;
    const blueVariant = parent.variants.find((x) => x.sourceProductId === ids.Blue)!;
    const r = await sf(`/products/${blueSlug}`);
    assert.equal(r.status, 308);
    assert.equal(r.location, `/products/${parent.slug}?variant=${blueVariant.id}`);
    const list = await (await fetch(`${STOREFRONT_URL}/api/products`)).json();
    assert.equal(list.data.filter((x: any) => x.name.startsWith(base)).length, 1);
    // A cart saved before the grouping follows the listing to its new option.
    const q = await quote([{ productId: ids.Blue, quantity: 1 }]);
    assert.deepEqual(q.body.data.moved, [{ from: ids.Blue, productId: ids.Red, variantId: blueVariant.id }]);
    // A CJ order for the Blue option uses Blue's own CJ variant id.
    const vRef = await prisma.productVariant.findUniqueOrThrow({ where: { id: blueVariant.id } });
    assert.equal(vRef.supplierVariantId, vids.Blue);
    // Approving twice is refused.
    assert.equal((await call(`/api/variant-suggestions/${suggestionId}`, { cookie: pm.cookie, json: { action: 'reject' } })).status, 409);
    // The grouped listings are not suggested again.
    await call('/api/variant-suggestions/scan', { cookie, json: {} });
    assert.equal(await prisma.variantGroupSuggestion.count({ where: { productIds: { hasSome: Object.values(ids) }, status: 'PENDING' } }), 0);
  });

  test('rejecting keeps the listings separate, and the same group is not suggested again', async () => {
    const other = `Grouping Mug ${uid()}`;
    const made = [];
    for (const c of ['Black', 'White']) {
      made.push(await prisma.product.create({ data: { name: `${other} – ${c}`, slug: `grouping-mug-${c.toLowerCase()}-${uid()}`, priceAmount: '3000', status: 'ACTIVE', stockQuantity: 2, supplierName: 'CJdropshipping', supplierSku: `CJMUG${c}${uid()}`, supplierVariantId: `MVID-${c}-${uid()}` } }));
    }
    await call('/api/variant-suggestions/scan', { cookie, json: {} });
    const s = await prisma.variantGroupSuggestion.findFirstOrThrow({ where: { title: other } });
    const rej = await call(`/api/variant-suggestions/${s.id}`, { cookie, json: { action: 'reject', note: 'Different products' } });
    assert.equal(rej.status, 200, JSON.stringify(rej.body));
    assert.equal((await prisma.variantGroupSuggestion.findUniqueOrThrow({ where: { id: s.id } })).status, 'REJECTED');
    assert.equal(await prisma.product.count({ where: { id: { in: made.map((m) => m.id) }, status: 'ACTIVE', mergedIntoId: null } }), 2);
    await call('/api/variant-suggestions/scan', { cookie, json: {} });
    assert.equal(await prisma.variantGroupSuggestion.count({ where: { title: other } }), 1);
  });
});
