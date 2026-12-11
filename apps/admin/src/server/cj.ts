/**
 * CJdropshipping (CJ) supplier integration, API 2.0 (https://developers.cjdropshipping.com).
 *
 * - The API key comes only from the server environment (CJ_API_KEY) and is never stored, logged or
 *   shown. It is exchanged for an access token (POST /authentication/getAccessToken, valid 180 days),
 *   which is kept in this process's memory only and sent in the CJ-Access-Token header.
 * - CJ allows one request per second, so every call goes through a one-at-a-time queue.
 * - CJ prices are in US dollars. The shop sells in naira, so the selling price is
 *   CJ variant price × (1 + markup) × the shop's current USD rate (Currency page), rounded up to the
 *   whole naira. The markup is a store setting (default 10%).
 * - Imported products are published (Active) straight away with CJ's images, stock, weight and size.
 * - Customer orders are sent to CJ only after an admin approves them (see cj-orders.ts).
 */
import { createHash } from 'node:crypto';
import { runtimeEnv } from '@flicker/db/credential-runtime';
import { prisma } from '@flicker/db';
import { getEffectiveRates } from '@flicker/db/rates';
import { deleteUpload, getMaxUploadBytes, saveImage } from '@flicker/db/storage';
import { slugify } from '../lib/validation';
import { recordAudit, type AuditActor } from './audit';
import { ServiceError } from './errors';

export const CJ_SUPPLIER_NAME = 'CJdropshipping';
export const CJ_SETTINGS_KEY = 'cj.settings';
export const DEFAULT_MARKUP_PERCENT = 10;
const DEFAULT_BASE_URL = 'https://developers.cjdropshipping.com/api2.0/v1';
const MAX_IMAGES = 6;
export const SYNC_BATCH = 40;

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** API base URL: the official host, or a local mock for automated tests. Never user input. */
export function cjBaseUrl(): string {
  const raw = process.env.CJ_API_BASE_URL?.trim();
  if (!raw) return DEFAULT_BASE_URL;
  const u = new URL(raw);
  const ok = (u.protocol === 'https:' && u.hostname === 'developers.cjdropshipping.com') || (u.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(u.hostname));
  if (!ok) throw new ServiceError(503, 'CJ_API_BASE_URL must be the official CJ API address.');
  return raw.replace(/\/$/, '');
}

/** The key as Coolify passes it: surrounding whitespace or quotes (a common copy-paste slip) are ignored. */
/** Switched off in Admin → API & Integrations (CJ_ENABLED=false): no CJ calls at all (import, sync, orders). */
export function cjSwitchedOff(): boolean {
  return runtimeEnv().CJ_ENABLED?.trim().toLowerCase() === 'false';
}

export function cjApiKey(): string | null {
  if (cjSwitchedOff()) return null;
  const v = runtimeEnv().CJ_API_KEY?.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return v ? v : null;
}

export function cjConfigured(): boolean {
  return cjApiKey() !== null;
}

/**
 * Names (never values) of environment variables that look like a CJ key but are not CJ_API_KEY, so staff can
 * see when the key was saved under another name or on the other service.
 */
export function cjLookalikeEnvNames(): string[] {
  return Object.keys(process.env)
    .filter((k) => k !== 'CJ_API_KEY' && /(^|_)CJ(_|$)|CJDROPSHIPPING|DROPSHIP/i.test(k) && /KEY|TOKEN|SECRET/i.test(k))
    .sort();
}

/** One real catalogue request, used by "Test CJ connection". Reports CJ's own answer. */
export async function testCjConnection(): Promise<{ ok: true; total: number; sample: string[] } | { ok: false; error: string }> {
  if (!cjConfigured()) return { ok: false, error: cjSwitchedOff() ? 'CJdropshipping is switched off in API & Integrations.' : 'CJ_API_KEY is not set on the Admin Portal service.' };
  try {
    const r = await searchCj({ keyWord: 'kitchen', page: 1 });
    return { ok: true, total: r.total, sample: r.items.slice(0, 3).map((i) => i.name) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'CJdropshipping could not be reached.' };
  }
}

/**
 * autoOrder (owner instruction, 10 Dec 2026 20:37, repeated after a warning): paid orders with CJ items are sent
 * to CJ automatically, without waiting for an admin. On by default; staff can switch it off on the CJ page.
 */
export type CjSettings = { markupPercent: number; fromCountryCode: string; logisticName: string | null; autoOrder: boolean };
const DEFAULT_FROM_COUNTRY = 'CN';

export async function getCjSettings(): Promise<CjSettings & { updatedByName?: string; updatedAt?: Date }> {
  const row = await prisma.storeSetting.findUnique({ where: { key: CJ_SETTINGS_KEY } });
  const v = (row?.value ?? {}) as Partial<CjSettings>;
  const m = Number(v.markupPercent);
  return {
    markupPercent: Number.isFinite(m) && m >= 0 && m <= 500 ? m : DEFAULT_MARKUP_PERCENT,
    fromCountryCode: typeof v.fromCountryCode === 'string' && /^[A-Z]{2}$/.test(v.fromCountryCode) ? v.fromCountryCode : DEFAULT_FROM_COUNTRY,
    logisticName: typeof v.logisticName === 'string' && v.logisticName.trim() ? v.logisticName.trim() : null,
    autoOrder: typeof v.autoOrder === 'boolean' ? v.autoOrder : true,
    updatedByName: row?.updatedByName, updatedAt: row?.updatedAt,
  };
}

export async function saveCjSettings(input: Partial<CjSettings>, actor: AuditActor) {
  const before = await getCjSettings();
  const next: CjSettings = {
    markupPercent: input.markupPercent ?? before.markupPercent,
    fromCountryCode: input.fromCountryCode ?? before.fromCountryCode,
    logisticName: input.logisticName !== undefined ? input.logisticName?.trim() || null : before.logisticName,
    autoOrder: input.autoOrder ?? before.autoOrder,
  };
  const changes = [
    next.markupPercent !== before.markupPercent ? `markup ${before.markupPercent}% → ${next.markupPercent}%` : null,
    next.fromCountryCode !== before.fromCountryCode ? `dispatch warehouse country ${before.fromCountryCode} → ${next.fromCountryCode}` : null,
    next.logisticName !== before.logisticName ? `shipping method ${before.logisticName ?? 'cheapest quoted'} → ${next.logisticName ?? 'cheapest quoted'}` : null,
    next.autoOrder !== before.autoOrder ? `automatic supplier ordering ${before.autoOrder ? 'on' : 'off'} → ${next.autoOrder ? 'on' : 'off'}` : null,
  ].filter(Boolean);
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({
      where: { key: CJ_SETTINGS_KEY },
      create: { key: CJ_SETTINGS_KEY, value: next, updatedByName: actor.name },
      update: { value: next, updatedByName: actor.name },
    });
    await recordAudit(tx, actor, { action: 'cj.settings', entityType: 'Supplier', summary: `CJdropshipping settings changed: ${changes.join('; ') || 'no change'}.` });
  });
  return getCjSettings();
}

// ---------------------------------------------------------------------------
// Pricing
// ---------------------------------------------------------------------------

/** Selling price in naira: USD cost × (1 + markup%) × naira per USD, rounded up to the whole naira. */
export function cjSellingPriceNgn(costUsd: number, markupPercent: number, ngnPerUsd: number): number {
  if (!(costUsd > 0) || !(ngnPerUsd > 0) || !(markupPercent >= 0)) throw new ServiceError(400, 'Cannot price this product: missing cost or exchange rate.');
  // Work in kobo with integers to avoid floating-point drift, then round up to whole naira.
  const kobo = Math.round(costUsd * 100) * (100 + markupPercent) * ngnPerUsd / 100;
  return Math.ceil(Math.round(kobo) / 100);
}

export async function usdRate(): Promise<{ ngnPer: number; source: string; observedAt: string } | null> {
  const { rates } = await getEffectiveRates();
  const r = rates.USD;
  return r && r.ngnPer > 0 ? { ngnPer: r.ngnPer, source: r.source, observedAt: r.observedAt } : null;
}

// ---------------------------------------------------------------------------
// HTTP client: token cache, 1 request per second, CJ response envelope
// ---------------------------------------------------------------------------

type Envelope<T> = { code: number; result?: boolean; success?: boolean; message?: string | null; data: T; requestId?: string };

let token: { value: string; expiresAt: number; keyHash: string } | null = null;
let queue: Promise<unknown> = Promise.resolve();
let lastCall = 0;

/** Test hook: forget the cached token. */
export function resetCjClient() {
  token = null;
  lastCall = 0;
}

function minIntervalMs() {
  const n = Number(process.env.CJ_MIN_INTERVAL_MS);
  return Number.isFinite(n) && n >= 0 ? n : 1100;
}

/** Runs CJ calls one at a time, at most one per second (CJ's documented limit). */
function throttled<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const wait = lastCall + minIntervalMs() - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastCall = Date.now();
    return fn();
  });
  queue = run.catch(() => undefined);
  return run;
}

export class CjError extends ServiceError {
  constructor(message: string, public cjCode?: number) {
    super(502, message);
  }
}

async function raw<T>(method: 'GET' | 'POST', path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown; auth?: boolean } = {}): Promise<T> {
  const url = new URL(cjBaseUrl() + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.auth !== false) headers['CJ-Access-Token'] = await accessToken();
  const res = await throttled(() => fetch(url, { method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined, signal: AbortSignal.timeout(20_000) })).catch((e) => {
    throw new CjError(`Could not reach CJdropshipping: ${e instanceof Error ? e.message : 'network error'}.`);
  });
  if (res.status === 429) throw new CjError('CJdropshipping rate limit reached. Wait a minute and try again.', 429);
  const body = (await res.json().catch(() => null)) as Envelope<T> | null;
  if (!body || typeof body.code !== 'number') throw new CjError(`CJdropshipping returned an unexpected response (HTTP ${res.status}).`);
  if (body.code !== 200 || body.result === false || body.success === false) throw new CjError(`CJdropshipping: ${body.message || 'request failed'} (code ${body.code}).`, body.code);
  return body.data;
}

async function accessToken(): Promise<string> {
  const apiKey = cjApiKey();
  if (!apiKey) throw new ServiceError(503, 'CJdropshipping is not configured. Save the CJ API key in API & Integrations or set CJ_API_KEY on the Admin Portal service.');
  // A rotated key (Admin → API & Integrations) gets its own token.
  const keyHash = createHash('sha256').update(apiKey).digest('hex');
  if (token && token.keyHash === keyHash && token.expiresAt > Date.now() + 60_000) return token.value;
  const data = await raw<{ accessToken: string; accessTokenExpiryDate?: string }>('POST', '/authentication/getAccessToken', { body: { apiKey }, auth: false });
  if (!data?.accessToken) throw new CjError('CJdropshipping did not return an access token.');
  const exp = Date.parse(data.accessTokenExpiryDate ?? '');
  token = { value: data.accessToken, expiresAt: Number.isFinite(exp) ? exp : Date.now() + 24 * 3600_000, keyHash };
  return token.value;
}

/**
 * "Test connection" for a given key: exchanges it for an access token (CJ's own authentication endpoint).
 * CJ limits how often a token can be requested, so a rate-limit answer is reported as such. The key and the
 * token are never returned.
 */
export async function verifyCjApiKey(apiKey: string): Promise<{ ok: boolean; message: string }> {
  try {
    const data = await raw<{ accessToken: string; accessTokenExpiryDate?: string }>('POST', '/authentication/getAccessToken', { body: { apiKey }, auth: false });
    if (!data?.accessToken) return { ok: false, message: 'CJdropshipping did not return an access token.' };
    if (apiKey === cjApiKey()) {
      const exp = Date.parse(data.accessTokenExpiryDate ?? '');
      token = { value: data.accessToken, expiresAt: Number.isFinite(exp) ? exp : Date.now() + 24 * 3600_000, keyHash: createHash('sha256').update(apiKey).digest('hex') };
    }
    return { ok: true, message: `CJdropshipping accepted the API key and issued an access token${data.accessTokenExpiryDate ? ` (valid until ${data.accessTokenExpiryDate.slice(0, 10)})` : ''}.` };
  } catch (e) {
    const m = e instanceof Error ? e.message : 'CJdropshipping could not be reached.';
    return { ok: false, message: m.split(apiKey).join('[hidden]') };
  }
}

/** Authenticated call; on an authentication error the token is renewed once. */
export async function cjCall<T>(method: 'GET' | 'POST', path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown } = {}): Promise<T> {
  try {
    return await raw<T>(method, path, opts);
  } catch (e) {
    if (e instanceof CjError && (e.cjCode === 1600001 || e.cjCode === 1600003)) {
      token = null;
      return raw<T>(method, path, opts);
    }
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export type CjListItem = { pid: string; name: string; sku: string; image: string | null; costUsd: string; category: string | null; categoryId: string | null };
export type CjVariant = {
  vid: string; sku: string; name: string; key: string | null; image: string | null; costUsd: number;
  weightG: number | null; lengthMm: number | null; widthMm: number | null; heightMm: number | null; stock: number;
};
export type CjProduct = {
  pid: string; name: string; sku: string; description: string; images: string[]; category: string | null; categoryId: string | null;
  hsCode: string | null; weightG: number | null; variants: CjVariant[];
};

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').split('-')[0]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const call = cjCall;

/** CJ product list (listV2). categoryId filters by CJ third-level category (documented parameter). */
export async function searchCj(q: { keyWord?: string | null; page: number; categoryId?: string | null; size?: number }) {
  const data = await call<{ pageNumber?: number; totalRecords?: number; totalPages?: number; content?: { productList?: Record<string, unknown>[] }[] }>('GET', '/product/listV2', {
    query: { keyWord: q.keyWord ?? undefined, categoryId: q.categoryId ?? undefined, page: q.page, size: Math.min(100, Math.max(1, q.size ?? 20)), features: 'enable_category' },
  });
  const list = (data?.content ?? []).flatMap((c) => c.productList ?? []);
  return {
    page: q.page,
    total: Number(data?.totalRecords ?? list.length),
    pageCount: Math.max(1, Math.min(1000, Number(data?.totalPages ?? 1))),
    items: list.map((p): CjListItem => ({
      pid: String(p.id ?? p.pid ?? ''),
      name: String(p.nameEn ?? p.productNameEn ?? ''),
      sku: String(p.sku ?? p.spu ?? ''),
      image: typeof p.bigImage === 'string' ? p.bigImage : null,
      costUsd: String(p.nowPrice || p.sellPrice || '').replace(/\s*-+\s*/g, '–'),
      category: typeof p.threeCategoryName === 'string' ? p.threeCategoryName : null,
      categoryId: typeof p.categoryId === 'string' && p.categoryId ? p.categoryId : null,
    })).filter((p) => p.pid),
  };
}

/** Removes HTML from CJ descriptions (the shop shows plain text). */
export function plainText(html: string | null | undefined, max = 10000): string {
  return String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\s*(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max);
}

function stockOf(v: Record<string, unknown>): number {
  const inv = Array.isArray(v.inventories) ? (v.inventories as Record<string, unknown>[]) : [];
  if (inv.length) return inv.reduce((n, i) => n + (Number(i.totalInventory ?? i.totalInventoryNum) || 0), 0);
  // Without per-warehouse figures CJ may still send a total.
  return Math.max(0, Number(v.inventoryNum) || 0);
}

export async function getCjProduct(where: { pid?: string; variantSku?: string }): Promise<CjProduct> {
  // features=enable_inventory: without it CJ omits the per-warehouse stock (checked against the real API, 10 Dec 2026).
  const d = await call<Record<string, unknown>>('GET', '/product/query', { query: { pid: where.pid, variantSku: where.variantSku, features: 'enable_inventory' } });
  if (!d || !d.pid) throw new CjError('CJdropshipping did not return this product.');
  const images = Array.isArray(d.productImageSet) ? (d.productImageSet as unknown[]).filter((u): u is string => typeof u === 'string') : [];
  const variants = (Array.isArray(d.variants) ? (d.variants as Record<string, unknown>[]) : []).map((v): CjVariant => ({
    vid: String(v.vid ?? ''),
    sku: String(v.variantSku ?? ''),
    name: String(v.variantNameEn ?? d.productNameEn ?? ''),
    key: typeof v.variantKey === 'string' && v.variantKey ? v.variantKey : null,
    image: typeof v.variantImage === 'string' && v.variantImage ? v.variantImage : null,
    costUsd: Number(v.variantSellPrice ?? d.sellPrice) || 0,
    weightG: num(v.variantWeight),
    lengthMm: num(v.variantLength), widthMm: num(v.variantWidth), heightMm: num(v.variantHeight),
    stock: stockOf(v),
  })).filter((v) => v.vid && v.sku);
  return {
    pid: String(d.pid),
    name: String(d.productNameEn ?? ''),
    sku: String(d.productSku ?? ''),
    description: plainText(d.description as string),
    images: typeof d.bigImage === 'string' && !images.includes(d.bigImage) ? [d.bigImage, ...images] : images,
    category: typeof d.categoryName === 'string' ? d.categoryName : null,
    categoryId: typeof d.categoryId === 'string' && d.categoryId ? d.categoryId : null,
    hsCode: typeof d.entryCode === 'string' && /^[0-9.]{4,14}$/.test(d.entryCode) ? d.entryCode : null,
    weightG: num(d.productWeight),
    variants,
  };
}

// ---------------------------------------------------------------------------
// Import and sync
// ---------------------------------------------------------------------------

export async function cjSupplierId(): Promise<string> {
  const s = await prisma.supplier.upsert({
    where: { name: CJ_SUPPLIER_NAME },
    create: { name: CJ_SUPPLIER_NAME, notes: 'Dropshipping supplier connected through the CJdropshipping API. Products are imported and published automatically; customer orders are sent to CJ only after admin approval.' },
    update: {},
    select: { id: true },
  });
  return s.id;
}

/** Image URLs come from CJ. Only https (or the local test mock) is fetched; at most MAX_IMAGES, each within the upload limit. */
async function downloadImage(url: string): Promise<Uint8Array | null> {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  const mock = new URL(cjBaseUrl());
  const allowed = u.protocol === 'https:' ? !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/.test(u.hostname) : u.origin === mock.origin && mock.protocol === 'http:';
  if (!allowed) return null;
  try {
    const res = await fetch(u, { signal: AbortSignal.timeout(15_000), redirect: 'follow' });
    if (!res.ok) return null;
    const len = Number(res.headers.get('content-length'));
    if (len && len > getMaxUploadBytes()) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.length <= getMaxUploadBytes() ? buf : null;
  } catch {
    return null;
  }
}

const mmToCm = (mm: number | null) => (mm ? Math.max(0.1, Math.round(mm) / 10) : null);

export async function importCjVariant(input: { pid: string; vid: string; categoryId?: string | null; product?: CjProduct; reason?: string }, actor: AuditActor) {
  const [settings, rate, supplierId] = await Promise.all([getCjSettings(), usdRate(), cjSupplierId()]);
  if (!rate) throw new ServiceError(409, 'Record a USD exchange rate on the Currency page first: CJ prices are in US dollars and the shop sells in naira.');
  if (input.categoryId && !(await prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true } }))) throw new ServiceError(400, 'Category not found.');
  const p = input.product ?? (await getCjProduct({ pid: input.pid }));
  const v = p.variants.find((x) => x.vid === input.vid);
  if (!v) throw new ServiceError(404, 'This variant is no longer available on CJdropshipping.');
  const existing = await prisma.product.findFirst({ where: { supplierId, supplierSku: v.sku }, select: { id: true, name: true } });
  if (existing) throw new ServiceError(409, `Already imported as "${existing.name}".`, { productId: [existing.id] });
  const price = cjSellingPriceNgn(v.costUsd, settings.markupPercent, rate.ngnPer);
  const name = (p.variants.length > 1 && v.key ? `${p.name} – ${v.key}` : p.name).slice(0, 200) || v.sku;
  const base = slugify(name).slice(0, 80) || 'cj-product';
  const slug = (await prisma.product.findUnique({ where: { slug: base }, select: { id: true } })) ? `${base}-${v.sku.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(-24)}` : base;
  const dims = v.lengthMm && v.widthMm && v.heightMm ? { lengthCm: mmToCm(v.lengthMm), widthCm: mmToCm(v.widthMm), heightCm: mmToCm(v.heightMm) } : {};
  const weightG = v.weightG ?? p.weightG;
  const product = await prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        name, slug,
        shortDescription: p.description ? p.description.split('\n')[0].slice(0, 500) : null,
        description: p.description || null,
        sku: v.sku.slice(0, 64),
        priceAmount: price.toFixed(2),
        priceCurrency: 'NGN',
        status: 'ACTIVE',
        stockQuantity: Math.min(v.stock, 1_000_000),
        supplierId, supplierName: CJ_SUPPLIER_NAME, supplierSku: v.sku, supplierVariantId: v.vid,
        hsCode: p.hsCode, originCountry: 'CN',
        categoryId: input.categoryId ?? null,
        weightKg: weightG ? (Math.round(weightG) / 1000).toFixed(3) : null,
        ...dims,
      },
    });
    if (created.stockQuantity > 0) {
      await tx.stockMovement.create({ data: { productId: created.id, change: created.stockQuantity, quantityAfter: created.stockQuantity, reason: 'ADMIN_SET', note: 'CJdropshipping import', adminUserId: actor.id } });
    }
    await recordAudit(tx, actor, {
      action: 'cj.import', entityType: 'Product', entityId: created.id,
      summary: `Imported "${name}" from CJdropshipping (${v.sku})${input.reason ? ` ${input.reason}` : ''} and published it: cost US$${v.costUsd.toFixed(2)} + ${settings.markupPercent}% at ₦${rate.ngnPer}/US$ = ₦${price.toLocaleString('en-NG')}.`,
    });
    return created;
  });
  // Copy images into the shop's own storage (never hot-linked). A failed image does not undo the import.
  const urls = [...new Set([v.image, ...p.images].filter((u): u is string => !!u))].slice(0, MAX_IMAGES);
  let position = 0;
  for (const url of urls) {
    const bytes = await downloadImage(url);
    if (!bytes) continue;
    try {
      const saved = await saveImage(['products', product.id], bytes);
      await prisma.productImage.create({ data: { productId: product.id, url: saved.url, alt: name, position: position++ } }).catch(async (e) => {
        await deleteUpload(saved.url).catch(() => undefined);
        throw e;
      });
    } catch {
      /* unsupported or oversized image: skipped */
    }
  }
  return { id: product.id, name, price, images: position, stock: product.stockQuantity };
}

export type SyncResult = { checked: number; priceChanged: number; stockChanged: number; failed: { name: string; error: string }[]; remaining: number };

/**
 * Updates price and stock of imported CJ products from CJ (oldest-updated first, SYNC_BATCH per run
 * to respect CJ's one-request-per-second limit). Prices use the current markup and USD rate.
 */
export async function syncCjProducts(actor: AuditActor): Promise<SyncResult> {
  const [settings, rate, supplierId] = await Promise.all([getCjSettings(), usdRate(), cjSupplierId()]);
  if (!rate) throw new ServiceError(409, 'Record a USD exchange rate on the Currency page first.');
  const where = { supplierId, supplierSku: { not: null }, status: { not: 'ARCHIVED' as const } };
  const [total, products] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({ where, orderBy: { updatedAt: 'asc' }, take: SYNC_BATCH, select: { id: true, name: true, supplierSku: true, supplierVariantId: true, priceAmount: true, stockQuantity: true } }),
  ]);
  const result: SyncResult = { checked: 0, priceChanged: 0, stockChanged: 0, failed: [], remaining: Math.max(0, total - SYNC_BATCH) };
  for (const prod of products) {
    try {
      const cj = await getCjProduct({ variantSku: prod.supplierSku! });
      const v = cj.variants.find((x) => x.sku === prod.supplierSku);
      if (!v) throw new Error('variant no longer offered');
      const price = cjSellingPriceNgn(v.costUsd, settings.markupPercent, rate.ngnPer);
      const stock = Math.min(v.stock, 1_000_000);
      const priceChanged = Number(prod.priceAmount) !== price;
      const stockChanged = prod.stockQuantity !== stock;
      await prisma.$transaction(async (tx) => {
        await tx.product.update({ where: { id: prod.id }, data: { priceAmount: price.toFixed(2), stockQuantity: stock, ...(prod.supplierVariantId !== v.vid ? { supplierVariantId: v.vid } : {}) } });
        if (stockChanged) await tx.stockMovement.create({ data: { productId: prod.id, change: stock - prod.stockQuantity, quantityAfter: stock, reason: 'ADMIN_SET', note: 'CJdropshipping stock sync', adminUserId: actor.id } });
        if (priceChanged) await recordAudit(tx, actor, { action: 'cj.price', entityType: 'Product', entityId: prod.id, summary: `CJ sync: price of "${prod.name}" ₦${Number(prod.priceAmount).toLocaleString('en-NG')} → ₦${price.toLocaleString('en-NG')} (cost US$${v.costUsd.toFixed(2)} + ${settings.markupPercent}% at ₦${rate.ngnPer}/US$).` });
      });
      result.checked++;
      if (priceChanged) result.priceChanged++;
      if (stockChanged) result.stockChanged++;
    } catch (e) {
      result.failed.push({ name: prod.name, error: e instanceof Error ? e.message : 'failed' });
      if (e instanceof CjError && e.cjCode === 429) break;
    }
  }
  return result;
}

export async function cjLinkedCount() {
  const s = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
  return s ? prisma.product.count({ where: { supplierId: s.id, supplierSku: { not: null } } }) : 0;
}

export type CjFreightOption = { name: string; priceUsd: number; days: string | null };

/** CJ's own freight quotes for one unit of a variant (read-only; nothing is ordered). Cheapest first. */
export async function cjFreightOptions(vid: string, from: string, to: string): Promise<CjFreightOption[]> {
  const options = await cjCall<{ logisticName?: string; logisticPrice?: number | string; logisticAging?: string }[]>('POST', '/logistic/freightCalculate', {
    body: { startCountryCode: from, endCountryCode: to, products: [{ vid, quantity: 1 }] },
  });
  return (options ?? [])
    .filter((o) => o.logisticName && Number(o.logisticPrice) >= 0)
    .map((o) => ({ name: String(o.logisticName), priceUsd: Number(o.logisticPrice), days: o.logisticAging ? String(o.logisticAging) : null }))
    .sort((a, b) => a.priceUsd - b.priceUsd);
}

// ---------------------------------------------------------------------------
// Customer delivery fee for CJ items (management decision, 10 Dec 2026): CJ items are charged CJ's own
// freight to the customer's country (the method set in Dispatch settings, else the cheapest), converted
// to naira at the shop's USD rate and rounded up. Never invented: without a CJ quote the fee is left for
// staff to confirm.
// ---------------------------------------------------------------------------

export type CjCartFreight =
  | { status: 'QUOTED'; productIds: string[]; feeNgn: number; usd: number; logisticName: string; days: string | null; rate: number }
  | { status: 'UNAVAILABLE'; productIds: string[]; reason: string }
  | { status: 'NONE' };

const freightCache = new Map<string, { at: number; ttl: number; value: CjCartFreight }>();
const FREIGHT_TTL_MS = 6 * 3600_000;

export function resetCjFreightCache() {
  freightCache.clear();
}

export async function cjFreightForCart(items: { productId: string; quantity: number }[], country: string): Promise<CjCartFreight> {
  const supplier = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
  if (!supplier) return { status: 'NONE' };
  const products = await prisma.product.findMany({
    where: { id: { in: items.map((i) => i.productId) }, supplierId: supplier.id, supplierVariantId: { not: null } },
    select: { id: true, supplierVariantId: true },
  });
  if (!products.length) return { status: 'NONE' };
  const productIds = products.map((p) => p.id);
  const qty = new Map<string, number>();
  for (const i of items) qty.set(i.productId, (qty.get(i.productId) ?? 0) + i.quantity);
  const lines = products.map((p) => ({ vid: p.supplierVariantId!, quantity: qty.get(p.id) ?? 1 })).sort((a, b) => a.vid.localeCompare(b.vid));
  const [settings, rate] = await Promise.all([getCjSettings(), usdRate()]);
  if (!rate) return { status: 'UNAVAILABLE', productIds, reason: 'No USD exchange rate is recorded.' };
  if (!cjConfigured()) return { status: 'UNAVAILABLE', productIds, reason: 'CJdropshipping is not connected.' };
  const to = country.toUpperCase();
  const key = `${settings.fromCountryCode}|${to}|${settings.logisticName ?? '*'}|${lines.map((l) => `${l.vid}x${l.quantity}`).join(',')}|${rate.ngnPer}`;
  const hit = freightCache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) return { ...hit.value, productIds } as CjCartFreight;
  let value: CjCartFreight;
  let ttl = FREIGHT_TTL_MS;
  try {
    const options = await cjCall<{ logisticName?: string; logisticPrice?: number | string; logisticAging?: string }[]>('POST', '/logistic/freightCalculate', {
      body: { startCountryCode: settings.fromCountryCode, endCountryCode: to, products: lines },
    });
    const usable = (options ?? []).filter((o) => o.logisticName && Number(o.logisticPrice) > 0);
    const chosen = settings.logisticName
      ? usable.find((o) => o.logisticName === settings.logisticName)
      : usable.sort((a, b) => Number(a.logisticPrice) - Number(b.logisticPrice))[0];
    if (!chosen) {
      value = { status: 'UNAVAILABLE', productIds, reason: settings.logisticName ? `CJ method "${settings.logisticName}" does not serve ${to} for these items.` : `CJ offers no shipping method to ${to} for these items.` };
    } else {
      const usd = Number(chosen.logisticPrice);
      value = { status: 'QUOTED', productIds, feeNgn: Math.ceil(usd * rate.ngnPer), usd, logisticName: String(chosen.logisticName), days: chosen.logisticAging ? String(chosen.logisticAging) : null, rate: rate.ngnPer };
    }
  } catch (e) {
    value = { status: 'UNAVAILABLE', productIds, reason: e instanceof Error ? e.message : 'CJ freight quote unavailable.' };
    ttl = 60_000; // retry soon after a CJ error
  }
  freightCache.set(key, { at: Date.now(), ttl, value });
  if (freightCache.size > 5000) freightCache.clear();
  return value;
}
