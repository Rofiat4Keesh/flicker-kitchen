import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { call, imageForm, loginAs, PNG_BYTES, prisma, storefront, uid } from './helpers';

const UPLOAD_DIR = process.env.UPLOAD_DIR!;
let cookie: string;
let productId: string;

before(async () => {
  assert.ok(UPLOAD_DIR, 'UPLOAD_DIR must be set for image tests');
  ({ cookie } = await loginAs('ADMIN'));
  const p = await call('/api/products', { cookie, json: { name: `Photo Product ${uid()}`, priceAmount: '1000', status: 'ACTIVE', stockQuantity: 3 } });
  productId = p.body.data.id;
});
after(() => prisma.$disconnect());

const fileFor = (url: string) => path.join(UPLOAD_DIR, ...url.replace('/uploads/', '').split('/'));

describe('product image upload, reorder and delete', () => {
  test('rejects signed-out uploads and non-images (by content, not file name)', async () => {
    assert.equal((await call(`/api/products/${productId}/images`, { form: imageForm(PNG_BYTES, 'a.png', 'image/png') })).status, 401);
    const txt = await call(`/api/products/${productId}/images`, { cookie, form: imageForm(Buffer.from('hello, not an image'), 'fake.png', 'image/png') });
    assert.equal(txt.status, 400);
    assert.match(txt.body.error, /JPEG, PNG or WebP/);
    const svg = await call(`/api/products/${productId}/images`, { cookie, form: imageForm(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg', 'image/svg+xml') });
    assert.equal(svg.status, 400);
    assert.equal((await call(`/api/products/${productId}/images`, { cookie, form: new FormData() })).status, 400);
    assert.equal((await call('/api/products/missing-product/images', { cookie, form: imageForm(PNG_BYTES, 'a.png', 'image/png') })).status, 404);
    assert.equal(await prisma.productImage.count({ where: { productId } }), 0);
  });

  test('uploads to UPLOAD_DIR, never overwrites, and is served by the storefront and admin', async () => {
    const first = await call(`/api/products/${productId}/images`, { cookie, form: imageForm(PNG_BYTES, 'kettle.png', 'image/png') });
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const img1 = first.body.data[0];
    assert.match(img1.url, new RegExp(`^/uploads/products/${productId}/[0-9a-f-]{36}\\.png$`));
    assert.equal(img1.position, 0);
    assert.ok(existsSync(fileFor(img1.url)), 'file written to the upload volume');
    assert.deepEqual(readFileSync(fileFor(img1.url)), PNG_BYTES);

    // Same file name again → a NEW file; the first one is untouched.
    const second = await call(`/api/products/${productId}/images`, { cookie, form: imageForm(PNG_BYTES, 'kettle.png', 'image/png') });
    const img2 = second.body.data[0];
    assert.notEqual(img2.url, img1.url);
    assert.equal(img2.position, 1);
    assert.deepEqual(readFileSync(fileFor(img1.url)), PNG_BYTES);
    assert.equal(readdirSync(path.join(UPLOAD_DIR, 'products', productId)).length, 2);

    const sf = await storefront(img1.url);
    assert.equal(sf.status, 200);
    assert.equal(sf.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await sf.arrayBuffer()), PNG_BYTES);
    if (process.env.SF_UPLOAD_DIR && process.env.SF_UPLOAD_DIR !== UPLOAD_DIR) {
      // Separate volumes: the storefront fetched the image from the Admin service.
      assert.equal(sf.headers.get('x-flicker-upload-source'), 'admin');
      assert.equal(sf.headers.get('cache-control'), 'public, max-age=31536000, immutable');
      const opt = await storefront(`/_next/image?url=${encodeURIComponent(img1.url)}&w=256&q=75`);
      assert.equal(opt.status, 200, 'the image optimizer works through the fallback');
    }
    assert.equal((await storefront('/uploads/products/x/00000000-0000-0000-0000-000000000000.png')).status, 404);
    const ad = await call(img1.url);
    assert.equal(ad.status, 200);
    assert.ok(await prisma.adminAuditLog.findFirst({ where: { entityType: 'Product', entityId: productId, action: 'product.imageAdd' } }), 'uploads are audited');
    assert.equal((await storefront('/uploads/../package.json')).status, 404);
    assert.equal((await storefront('/uploads/products/x/..%2F..%2Fsecret.png')).status, 404);

    // The storefront catalogue uses the first image.
    const api = await (await storefront('/api/products')).json();
    const pub = api.data.find((p: any) => p.id === productId);
    assert.equal(pub.images[0].url, img1.url);
    const shop = await (await storefront('/shop')).text();
    assert.ok(shop.includes(encodeURIComponent(img1.url)) || shop.includes(img1.url), 'shop page renders the uploaded image');
  });

  test('reorder changes the main image; invalid orders are rejected', async () => {
    const images = await prisma.productImage.findMany({ where: { productId }, orderBy: { position: 'asc' } });
    assert.equal(images.length, 2);
    const reversed = [images[1].id, images[0].id];
    const res = await call(`/api/products/${productId}/images`, { cookie, method: 'PATCH', json: { imageIds: reversed } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.map((i: any) => i.id), reversed);
    const api = await (await storefront('/api/products')).json();
    assert.equal(api.data.find((p: any) => p.id === productId).images[0].id, images[1].id);
    assert.equal((await call(`/api/products/${productId}/images`, { cookie, method: 'PATCH', json: { imageIds: [images[0].id] } })).status, 400);
    assert.equal((await call(`/api/products/${productId}/images`, { cookie, method: 'PATCH', json: { imageIds: [images[0].id, images[0].id] } })).status, 400);
  });

  test('alt text can be edited', async () => {
    const img = await prisma.productImage.findFirstOrThrow({ where: { productId } });
    const res = await call(`/api/products/${productId}/images/${img.id}`, { cookie, method: 'PATCH', json: { alt: 'Matte black kettle on a counter' } });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.alt, 'Matte black kettle on a counter');
  });

  test('replace swaps the file in place: same image record, position and alt; old file removed', async () => {
    const before = await prisma.productImage.findMany({ where: { productId }, orderBy: { position: 'asc' } });
    const target = before[0];
    const url = `/api/products/${productId}/images/${target.id}`;
    const NEW_BYTES = PNG_BYTES;
    assert.equal((await call(url, { method: 'PUT', form: imageForm(NEW_BYTES, 'n.png', 'image/png', 'file') })).status, 401);
    assert.equal((await call(url, { cookie, method: 'PUT', form: imageForm(Buffer.from('not an image'), 'n.png', 'image/png', 'file') })).status, 400);
    assert.equal((await call(url, { cookie, method: 'PUT', form: new FormData() })).status, 400);
    assert.equal((await call(`/api/products/${productId}/images/missing-image`, { cookie, method: 'PUT', form: imageForm(NEW_BYTES, 'n.png', 'image/png', 'file') })).status, 404);
    assert.ok(existsSync(fileFor(target.url)), 'failed replacements leave the original file');

    const res = await call(url, { cookie, method: 'PUT', form: imageForm(NEW_BYTES, 'new-photo.png', 'image/png', 'file') });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.id, target.id);
    assert.notEqual(res.body.data.url, target.url);
    assert.equal(res.body.data.position, target.position);
    assert.equal(res.body.data.alt, target.alt);
    assert.equal(existsSync(fileFor(target.url)), false, 'old file deleted');
    assert.ok(existsSync(fileFor(res.body.data.url)), 'new file written');
    assert.equal(await prisma.productImage.count({ where: { productId } }), before.length);
    assert.equal((await storefront(target.url)).status, 404);
    assert.equal((await storefront(res.body.data.url)).status, 200);
    const api = await (await storefront('/api/products')).json();
    assert.equal(api.data.find((p: any) => p.id === productId).images[0].url, res.body.data.url);
    const audit = await prisma.adminAuditLog.findFirst({ where: { action: 'product.imageReplace', entityId: productId } });
    assert.ok(audit, 'replacement is audited');
  });

  test('delete removes the record and the file; deleting a product removes its files', async () => {
    const [a, b] = await prisma.productImage.findMany({ where: { productId }, orderBy: { position: 'asc' } });
    const del = await call(`/api/products/${productId}/images/${a.id}`, { cookie, method: 'DELETE' });
    assert.equal(del.status, 200);
    assert.equal(existsSync(fileFor(a.url)), false);
    assert.equal((await storefront(a.url)).status, 404);
    assert.equal(await prisma.productImage.count({ where: { productId } }), 1);
    assert.equal((await call(`/api/products/${productId}/images/${a.id}`, { cookie, method: 'DELETE' })).status, 404);

    assert.equal((await call(`/api/products/${productId}`, { cookie, method: 'DELETE' })).status, 200);
    assert.equal(existsSync(fileFor(b.url)), false);
  });
});
