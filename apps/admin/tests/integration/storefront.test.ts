import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { call, loginAs, prisma, STOREFRONT_URL, storefront, uid } from './helpers';

let cookie: string;
let active: { id: string; slug: string; name: string };
let draft: { id: string; slug: string };
let categorySlug: string;
const tag = uid();

const quote = (items: unknown) =>
  fetch(`${STOREFRONT_URL}/api/cart/quote`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });

before(async () => {
  ({ cookie } = await loginAs('ADMIN'));
  const cat = await call('/api/categories', { cookie, json: { name: `Teaware ${tag}` } });
  categorySlug = cat.body.data.slug;
  const a = await call('/api/products', {
    cookie,
    json: { name: `Cast Iron Teapot ${tag}`, priceAmount: '15000.50', status: 'ACTIVE', stockQuantity: 2, isNewArrival: true, categoryId: cat.body.data.id, supplierName: 'Hidden Supplier', shortDescription: 'Keeps tea hot.' },
  });
  active = a.body.data;
  const d = await call('/api/products', { cookie, json: { name: `Draft Mug ${tag}`, priceAmount: '999', status: 'DRAFT', stockQuantity: 50 } });
  draft = d.body.data;
});
after(() => prisma.$disconnect());

describe('storefront: products, search and cart', () => {
  test('product page shows active products only, without internal data', async () => {
    const res = await storefront(`/products/${active.slug}`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.ok(html.includes(active.name));
    assert.ok(html.includes('In stock'));
    assert.ok(!html.includes('Hidden Supplier'));
    assert.equal((await storefront(`/products/${draft.slug}`)).status, 404);
    assert.equal((await storefront('/products/does-not-exist')).status, 404);
  });

  test('shop search, category filter and new arrivals', async () => {
    assert.ok((await (await storefront(`/shop?q=${encodeURIComponent('Teapot ' + tag)}`)).text()).includes(active.name));
    const miss = await (await storefront(`/shop?q=nothing-matches-${tag}`)).text();
    assert.ok(miss.includes('No products found'));
    assert.ok((await (await storefront(`/shop?category=${categorySlug}`)).text()).includes(active.name));
    assert.ok((await (await storefront('/shop?new=1')).text()).includes(active.name));
    assert.ok(!(await (await storefront(`/shop?q=${encodeURIComponent('Draft Mug ' + tag)}`)).text()).includes(`/products/${draft.slug}`), 'draft products are never listed');
  });

  test('cart is priced on the server; inactive/unknown items removed; stock checked without revealing it', async () => {
    const res = await quote([{ productId: active.id, quantity: 3, priceAmount: '1' }, { productId: draft.id, quantity: 1 }, { productId: 'unknown', quantity: 1 }]);
    assert.equal(res.status, 200);
    const { data } = await res.json();
    assert.equal(data.lines.length, 1);
    const line = data.lines[0];
    assert.equal(line.unitPrice, 15000.5, 'price from the database, not the browser');
    assert.equal(line.lineTotal, 45001.5);
    assert.equal(line.available, false, 'only 2 in stock');
    assert.equal('stockQuantity' in line, false);
    assert.deepEqual(data.removed.sort(), [draft.id, 'unknown'].sort());
    assert.equal(data.subtotals.NGN, 45001.5);

    const ok = await (await quote([{ productId: active.id, quantity: 1 }, { productId: active.id, quantity: 1 }])).json();
    assert.equal(ok.data.lines[0].quantity, 2, 'duplicate lines merged');
    assert.equal(ok.data.lines[0].available, true);

    // Admin changes are reflected immediately.
    await call(`/api/inventory/${active.id}`, { cookie, json: { mode: 'set', quantity: 0 } });
    assert.equal((await (await quote([{ productId: active.id, quantity: 1 }])).json()).data.lines[0].available, false);
    assert.ok((await (await storefront(`/products/${active.slug}`)).text()).includes('Out of stock'));
  });

  test('invalid carts are rejected', async () => {
    assert.equal((await quote([{ productId: active.id, quantity: 0 }])).status, 400);
    assert.equal((await quote([{ productId: active.id, quantity: 21 }])).status, 400);
    assert.equal((await quote('nope')).status, 400);
    const bad = await fetch(`${STOREFRONT_URL}/api/cart/quote`, { method: 'POST', body: 'not json' });
    assert.equal(bad.status, 400);
    assert.equal((await (await quote([])).json()).data.lines.length, 0);
  });

  test('every header and footer page loads', async () => {
    for (const path of ['/', '/shop', '/shop?search=1', '/cart', '/wishlist', '/account', '/contact', '/shipping', '/returns', '/faq']) {
      assert.equal((await storefront(path)).status, 200, path);
    }
    const home = await (await storefront('/')).text();
    assert.match(home, /data-testid="hero-photo"/, 'hero photograph shown');
    assert.match(home, /hero-photo\.webp/);
    assert.match(home, /orange casserole pot and a vase of white flowers/);
  });
});

describe('storefront: shipping strip, category grid and footer', () => {
  test('worldwide shipping strip, Shop by Category grid with every active category, footer About us + policies in columns', async () => {
    const home = await (await storefront('/')).text();
    const strip = home.match(/data-testid="service-strip"[\s\S]*?<\/ul>/)?.[0] ?? '';
    for (const t of ['Worldwide Shipping', 'Secure Order Handling', 'Delivery Tracking']) assert.match(strip, new RegExp(t), t);
    assert.match(strip, /href="\/track"/, 'Delivery Tracking opens order tracking');
    assert.doesNotMatch(home, /Delivery across Nigeria · fee shown/);
    assert.match(home, />Worldwide shipping</, 'trust card reflects worldwide shipping');
    assert.doesNotMatch(home, /Delivery across Nigeria/, 'no Nigeria-only wording on the homepage');
    assert.doesNotMatch(home, /data-testid="category-nav"/, 'no horizontal category row in the header');
    const grid = home.match(/<ul[^>]*data-testid="category-grid"[\s\S]*?<\/ul>/)?.[0] ?? '';
    assert.match(home, /Shop by Category/);
    for (const c of await prisma.category.findMany({ where: { isActive: true, products: { some: { status: 'ACTIVE' } } }, select: { slug: true } })) {
      assert.match(grid, new RegExp(`href="/shop\\?category=${c.slug}"`), c.slug);
    }
    const bar = home.match(/<nav aria-label="About and policies" data-testid="footer-policies"[\s\S]*?<\/nav>/)?.[0] ?? '';
    for (const s of ['about', 'policies/terms', 'policies/privacy', 'policies/cookies', 'policies/billing', 'policies/shipping', 'policies/returns', 'policies/order-processing', 'policies/cancellation', 'policies/warranty', 'policies/complaints', 'policies/acceptable-use']) {
      assert.match(bar, new RegExp(`href="/${s}"`), s);
      assert.equal((await storefront(`/${s}`)).status, 200, s);
    }
    assert.match(await (await storefront('/about')).text(), /About us/);
  });
});

describe('storefront: publishing from the Admin Portal', () => {
  test('a draft is hidden; setting it Active publishes it to the shop; archiving removes it', async () => {
    const name = `Publish Me Bowl ${uid()}`;
    const fields = { name, priceAmount: '4200', priceCurrency: 'NGN', stockQuantity: 7, categoryId: (await prisma.category.findFirstOrThrow({ where: { slug: categorySlug } })).id };
    const created = await call('/api/products', { cookie, json: { ...fields, status: 'DRAFT' } });
    assert.equal(created.status, 201);
    const { id, slug } = created.body.data;
    assert.ok(!(await (await storefront('/shop')).text()).includes(name));
    assert.equal((await storefront(`/products/${slug}`)).status, 404);

    assert.equal((await call(`/api/products/${id}`, { cookie, method: 'PATCH', json: { ...fields, status: 'ACTIVE' } })).status, 200);
    assert.ok((await (await storefront('/shop')).text()).includes(name), 'visible in the shop');
    assert.ok((await (await storefront(`/shop?category=${categorySlug}`)).text()).includes(name), 'listed under its category');
    const page = await storefront(`/products/${slug}`);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(name));

    assert.equal((await call(`/api/products/${id}`, { cookie, method: 'PATCH', json: { ...fields, status: 'ARCHIVED' } })).status, 200);
    assert.ok(!(await (await storefront('/shop')).text()).includes(name));
  });

  test('with no active products the shop shows a real empty state, never sample items', async () => {
    const activeIds = (await prisma.product.findMany({ where: { status: 'ACTIVE' }, select: { id: true } })).map((p) => p.id);
    await prisma.product.updateMany({ where: { id: { in: activeIds } }, data: { status: 'DRAFT' } });
    try {
      const shop = await (await storefront('/shop')).text();
      assert.match(shop, /New products are coming soon/);
      assert.doesNotMatch(shop, /Starter|Preview item|unsplash/i);
      const home = await (await storefront('/')).text();
      assert.match(home, /New products are coming soon/);
      assert.doesNotMatch(home, /unsplash|Shop by category/i);
      // Staff are told why, and the shop health check reports zero Active products.
      const health = await (await storefront('/api/health')).json();
      assert.equal(health.ok, true);
      assert.equal(health.activeProducts, 0);
      const { cookie } = await loginAs('ADMIN');
      const dash = await call('/', { cookie });
      assert.equal(dash.status, 200);
      assert.match(dash.body, /New products are coming soon/);
      assert.match(dash.body, /data-testid="shop-empty-notice"/);
    } finally {
      await prisma.product.updateMany({ where: { id: { in: activeIds } }, data: { status: 'ACTIVE' } });
    }
  });

  test('health check: the shop and Admin Portal see the same catalogue (same database fingerprint)', async () => {
    const { catalogueSnapshot } = await import('@flicker/db/health');
    const res = await storefront('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = await res.json();
    const mine = await catalogueSnapshot();
    assert.equal(body.ok, true);
    assert.equal(body.activeProducts, await prisma.product.count({ where: { status: 'ACTIVE' } }));
    assert.equal(body.fingerprint, mine.fingerprint);
    assert.match(body.fingerprint, /^[0-9a-f]{16}$/);
    const { cookie } = await loginAs('ADMIN');
    assert.doesNotMatch((await call('/', { cookie })).body, /data-testid="shop-empty-notice"/, 'no warning while products are Active');
  });

  test('category links are live (nothing frozen at build time): homepage grid and shop filters', async () => {
    // The header category bar was replaced by the homepage "Shop by Category" grid; the shop page
    // filter chips and the mobile menu still list every active category.
    for (const path of ['/', '/shop']) {
      const html = await (await storefront(path)).text();
      assert.ok(html.includes(`href="/shop?category=${categorySlug}"`), `${path} lists the active category`);
    }
    for (const path of ['/cart', '/contact', '/faq', '/track', '/wishlist', '/account/login']) {
      assert.equal((await storefront(path)).status, 200, `${path} renders`);
    }
  });

  test('the home page shows real active categories from the database', async () => {
    const home = await (await storefront('/')).text();
    assert.match(home, /Shop by Category/);
    assert.ok(home.includes(`/shop?category=${categorySlug}`));
    assert.doesNotMatch(home, /unsplash/i);
  });
});

describe('storefront: SEO', () => {
  test('robots.txt, sitemap and product structured data use real data only', async () => {
    const robots = await (await storefront('/robots.txt')).text();
    assert.match(robots, /Disallow: \/admin/);
    assert.match(robots, /Disallow: \/checkout/);
    assert.match(robots, /Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);
    const sitemap = await (await storefront('/sitemap.xml')).text();
    assert.match(sitemap, /<urlset/);
    const active = await prisma.product.findFirst({ where: { status: 'ACTIVE' }, select: { slug: true, name: true, sku: true } });
    if (active) {
      assert.match(sitemap, new RegExp(`/products/${active.slug}<`));
      const html = await (await storefront(`/products/${active.slug}`)).text();
      const ld = /<script type="application\/ld\+json">(.*?)<\/script>/.exec(html);
      assert.ok(ld, 'product JSON-LD present');
      const data = JSON.parse(ld![1]);
      assert.equal(data['@type'], 'Product');
      assert.equal(data.name, active.name);
      const approved = await prisma.review.count({ where: { product: { slug: active.slug }, status: 'APPROVED' } });
      if (approved === 0) assert.equal(data.aggregateRating, undefined, 'no invented ratings');
      else assert.equal(data.aggregateRating.reviewCount, approved, 'ratings only from approved reviews');
      assert.match(html, new RegExp(`<link rel="canonical" href="[^"]*/products/${active.slug}"`));
    }
    const drafts = await prisma.product.findMany({ where: { status: { not: 'ACTIVE' } }, select: { slug: true }, take: 20 });
    for (const d of drafts) assert.doesNotMatch(sitemap, new RegExp(`/products/${d.slug}<`), 'drafts are never in the sitemap');
    const unpublished = await prisma.policy.findMany({ where: { publishedRevisionId: null }, select: { slug: true } });
    for (const u of unpublished) assert.doesNotMatch(sitemap, new RegExp(`/policies/${u.slug}<`));
  });
});
