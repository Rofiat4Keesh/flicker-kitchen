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
import { MAX_VARIANTS_PER_PRODUCT, optionKeyOf, optionsFromKeys, parseOptions, syncProductFromVariants, variantLabel, type VariantOptions } from '@flicker/db/variants';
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
 * There is no automatic supplier ordering: every CJ order needs an admin's approval after the customer has
 * paid (owner instruction, 16 Dec 2026). An old stored `autoOrder` value is ignored.
 */
export type CjSettings = { markupPercent: number; fromCountryCode: string; logisticName: string | null };
const DEFAULT_FROM_COUNTRY = 'CN';

export async function getCjSettings(): Promise<CjSettings & { updatedByName?: string; updatedAt?: Date }> {
  const row = await prisma.storeSetting.findUnique({ where: { key: CJ_SETTINGS_KEY } });
  const v = (row?.value ?? {}) as Partial<CjSettings>;
  const m = Number(v.markupPercent);
  return {
    markupPercent: Number.isFinite(m) && m >= 0 && m <= 500 ? m : DEFAULT_MARKUP_PERCENT,
    fromCountryCode: typeof v.fromCountryCode === 'string' && /^[A-Z]{2}$/.test(v.fromCountryCode) ? v.fromCountryCode : DEFAULT_FROM_COUNTRY,
    logisticName: typeof v.logisticName === 'string' && v.logisticName.trim() ? v.logisticName.trim() : null,
    updatedByName: row?.updatedByName, updatedAt: row?.updatedAt,
  };
}

export async function saveCjSettings(input: Partial<CjSettings>, actor: AuditActor) {
  const before = await getCjSettings();
  const next: CjSettings = {
    markupPercent: input.markupPercent ?? before.markupPercent,
    fromCountryCode: input.fromCountryCode ?? before.fromCountryCode,
    logisticName: input.logisticName !== undefined ? input.logisticName?.trim() || null : before.logisticName,
  };
  const changes = [
    next.markupPercent !== before.markupPercent ? `markup ${before.markupPercent}% → ${next.markupPercent}%` : null,
    next.fromCountryCode !== before.fromCountryCode ? `dispatch warehouse country ${before.fromCountryCode} → ${next.fromCountryCode}` : null,
    next.logisticName !== before.logisticName ? `shipping method ${before.logisticName ?? 'cheapest quoted'} → ${next.logisticName ?? 'cheapest quoted'}` : null,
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
  /** CJ's own option names when it sends them ("productKeyEn", e.g. "Color-Size"). */
  keyNames: string | null;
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
    keyNames: typeof d.productKeyEn === 'string' && d.productKeyEn.trim() ? d.productKeyEn.trim() : null,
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

/** Option names and each CJ variant's option values, worked out from CJ's variant keys (see optionsFromKeys). */
export function cjOptions(p: CjProduct) {
  const { names, values } = optionsFromKeys(p.variants.map((v) => v.key ?? v.name), p.keyNames);
  const byVid = new Map(p.variants.map((v, i) => [v.vid, Object.fromEntries(names.map((n, k) => [n, values[i][k]])) as VariantOptions]));
  return { names, byVid };
}

type ImportResult = { id: string; name: string; price: number; images: number; stock: number; added: number; variantIds: string[] };

/**
 * Imports a CJ product, or some of its variants, and publishes it (an admin importing or approving it is
 * the approval). Price = CJ cost + markup, converted to naira.
 *
 * One CJ product is ONE shop product: a CJ product with several variants becomes one product with options
 * (each variant keeps its own CJ SKU and vid, price, stock, weight, size and photo). Importing more variants
 * later adds them to that product. Nothing is listed twice: variants already in the shop are skipped (or,
 * for a single requested variant, refused), and if the CJ product is still listed as several separate
 * products the import stops until they are grouped (Products → Variant suggestions).
 */
export async function importCjProduct(input: { pid: string; vids?: string[]; categoryId?: string | null; product?: CjProduct; reason?: string; maxVariants?: number }, actor: AuditActor): Promise<ImportResult> {
  const [settings, rate, supplierId] = await Promise.all([getCjSettings(), usdRate(), cjSupplierId()]);
  if (!rate) throw new ServiceError(409, 'Record a USD exchange rate on the Currency page first: CJ prices are in US dollars and the shop sells in naira.');
  if (input.categoryId && !(await prisma.category.findUnique({ where: { id: input.categoryId }, select: { id: true } }))) throw new ServiceError(400, 'Category not found.');
  const p = input.product ?? (await getCjProduct({ pid: input.pid }));
  const chosen = input.vids ? p.variants.filter((v) => input.vids!.includes(v.vid)) : p.variants.slice(0, input.maxVariants ?? MAX_VARIANTS_PER_PRODUCT);
  if (!chosen.length) throw new ServiceError(404, input.vids ? 'This variant is no longer available on CJdropshipping.' : 'CJdropshipping has no variants for this product any more.');
  const skus = p.variants.map((v) => v.sku);
  const vids = p.variants.map((v) => v.vid);

  // Where is this CJ product already listed? (variants, plain products, or products created from it)
  const [asVariants, asProducts] = await Promise.all([
    prisma.productVariant.findMany({ where: { OR: [{ supplierSku: { in: skus } }, { supplierVariantId: { in: vids } }] }, select: { supplierSku: true, supplierVariantId: true, productId: true, product: { select: { name: true, status: true, mergedIntoId: true } } } }),
    prisma.product.findMany({ where: { supplierId, mergedIntoId: null, OR: [{ supplierProductId: p.pid }, { supplierSku: { in: skus } }, { supplierVariantId: { in: vids } }] }, select: { id: true, name: true, status: true, supplierSku: true, supplierVariantId: true, _count: { select: { variants: true } } } }),
  ]);
  const listed = (v: CjVariant) => asVariants.some((x) => x.supplierSku === v.sku || x.supplierVariantId === v.vid) || asProducts.some((x) => x._count.variants === 0 && (x.supplierSku === v.sku || x.supplierVariantId === v.vid));
  if (input.vids?.length === 1 && listed(chosen[0])) {
    const where = asVariants.find((x) => x.supplierSku === chosen[0].sku || x.supplierVariantId === chosen[0].vid);
    const prod = where ? { id: where.productId, name: where.product.name } : asProducts.find((x) => x.supplierSku === chosen[0].sku || x.supplierVariantId === chosen[0].vid)!;
    throw new ServiceError(409, `Already imported as "${prod.name}".`, { productId: [where ? where.productId : (prod as { id: string }).id] });
  }
  // Live (not archived) listings of this CJ product. Archived ones are history and are not reused.
  const targets = new Set<string>([...asVariants.filter((x) => x.product.status !== 'ARCHIVED' && !x.product.mergedIntoId).map((x) => x.productId), ...asProducts.filter((x) => x.status !== 'ARCHIVED').map((x) => x.id)]);
  if (targets.size > 1) throw new ServiceError(409, `"${p.name}" is already listed as ${targets.size} separate products. Group them first (Products → Variant suggestions), then import more of its variants.`);
  const fresh = chosen.filter((v) => !listed(v));
  const opts = cjOptions(p);
  const priceOf = (v: CjVariant) => cjSellingPriceNgn(v.costUsd, settings.markupPercent, rate.ngnPer);
  const dimsOf = (v: CjVariant) => (v.lengthMm && v.widthMm && v.heightMm ? { lengthCm: mmToCm(v.lengthMm), widthCm: mmToCm(v.widthMm), heightCm: mmToCm(v.heightMm) } : {});
  const kgOf = (g: number | null) => (g ? (Math.round(g) / 1000).toFixed(3) : null);
  const summary = (v: CjVariant) => `${v.sku}: cost US$${v.costUsd.toFixed(2)} + ${settings.markupPercent}% at ₦${rate.ngnPer}/US$ = ₦${priceOf(v).toLocaleString('en-NG')}`;

  const existingId = [...targets][0] ?? null;
  if (existingId && !fresh.length) {
    const e = await prisma.product.findUniqueOrThrow({ where: { id: existingId }, select: { id: true, name: true, priceAmount: true, stockQuantity: true } });
    return { id: e.id, name: e.name, price: Number(e.priceAmount), images: 0, stock: e.stockQuantity, added: 0, variantIds: [] };
  }

  // A CJ product with one variant stays a plain product (as before); with several, it gets options.
  const plain = !existingId && p.variants.length === 1;
  const created: { productId: string; variantIds: Map<string, string> } = { productId: '', variantIds: new Map() };
  const result = await prisma.$transaction(async (tx) => {
    let productId = existingId;
    let names: string[];
    if (!productId) {
      const v0 = fresh[0];
      const name = (p.name || v0.sku).slice(0, 200);
      const base = slugify(name).slice(0, 80) || 'cj-product';
      const slug = (await tx.product.findUnique({ where: { slug: base }, select: { id: true } })) ? `${base}-${(p.sku || p.pid).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(-24)}` : base;
      const weightG = v0.weightG ?? p.weightG;
      const prod = await tx.product.create({
        data: {
          name, slug,
          shortDescription: p.description ? p.description.split('\n')[0].slice(0, 500) : null,
          description: p.description || null,
          priceAmount: priceOf(v0).toFixed(2), priceCurrency: 'NGN', status: 'ACTIVE',
          stockQuantity: plain ? Math.min(v0.stock, 1_000_000) : 0,
          supplierId, supplierName: CJ_SUPPLIER_NAME, supplierProductId: p.pid,
          ...(plain ? { sku: v0.sku.slice(0, 64), supplierSku: v0.sku, supplierVariantId: v0.vid, ...dimsOf(v0) } : { optionNames: opts.names }),
          hsCode: p.hsCode, originCountry: 'CN', categoryId: input.categoryId ?? null,
          weightKg: kgOf(weightG),
        },
      });
      productId = prod.id;
      if (plain) {
        if (prod.stockQuantity > 0) await tx.stockMovement.create({ data: { productId, change: prod.stockQuantity, quantityAfter: prod.stockQuantity, reason: 'ADMIN_SET', note: 'CJdropshipping import', adminUserId: actor.id } });
        await recordAudit(tx, actor, { action: 'cj.import', entityType: 'Product', entityId: productId, summary: `Imported "${name}" from CJdropshipping (${v0.sku})${input.reason ? ` ${input.reason}` : ''} and published it: ${summary(v0)}.` });
        created.productId = productId;
        return { id: productId, name, price: priceOf(v0), stock: prod.stockQuantity, added: 1 };
      }
      names = opts.names;
    } else {
      const e = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { id: true, name: true, sku: true, optionNames: true, supplierSku: true, supplierVariantId: true, priceAmount: true, compareAtAmount: true, stockQuantity: true, weightKg: true, lengthCm: true, widthCm: true, heightCm: true, images: { orderBy: { position: 'asc' }, take: 1, select: { id: true } }, _count: { select: { variants: true } } } });
      names = e.optionNames.length ? e.optionNames : opts.names;
      if (e._count.variants === 0) {
        // An earlier single-variant listing: it becomes the first variant of the product (mapping unchanged).
        const own = p.variants.find((v) => v.sku === e.supplierSku || v.vid === e.supplierVariantId);
        const ownOptions = own ? opts.byVid.get(own.vid)! : Object.fromEntries(names.map((n) => [n, 'Standard']));
        await tx.product.update({ where: { id: productId }, data: { optionNames: names, sku: null, supplierSku: null, supplierVariantId: null, supplierProductId: p.pid, ...(e.name.startsWith(`${p.name} – `) ? { name: p.name.slice(0, 200) } : {}) } });
        await tx.productVariant.create({ data: { productId, options: ownOptions, optionKey: optionKeyOf(names, ownOptions), sku: e.sku, priceAmount: e.priceAmount, compareAtAmount: e.compareAtAmount, stockQuantity: e.stockQuantity, weightKg: e.weightKg, lengthCm: e.lengthCm, widthCm: e.widthCm, heightCm: e.heightCm, imageId: e.images[0]?.id ?? null, supplierSku: e.supplierSku, supplierVariantId: e.supplierVariantId, position: 0 } });
      }
    }
    const last = await tx.productVariant.findFirst({ where: { productId }, orderBy: { position: 'desc' }, select: { position: true } });
    let position = (last?.position ?? -1) + 1;
    const taken = new Set((await tx.productVariant.findMany({ where: { productId }, select: { optionKey: true } })).map((x) => x.optionKey));
    for (const v of fresh) {
      const fromCj = opts.byVid.get(v.vid)!;
      // The product's own option names (an admin may have renamed them) take the CJ values in order.
      let options: VariantOptions = Object.fromEntries(names.map((n, k) => [n, Object.values(fromCj)[k] ?? (k === 0 ? Object.values(fromCj).join(' / ') : 'Standard')]));
      let key = optionKeyOf(names, options);
      if (taken.has(key)) { options = { ...options, [names[names.length - 1]]: `${options[names[names.length - 1]]} (${v.sku})`.slice(0, 60) }; key = optionKeyOf(names, options); }
      taken.add(key);
      const pv = await tx.productVariant.create({
        data: {
          productId, options, optionKey: key, sku: v.sku.slice(0, 64), priceAmount: priceOf(v).toFixed(2), stockQuantity: Math.min(v.stock, 1_000_000),
          weightKg: kgOf(v.weightG ?? p.weightG), ...dimsOf(v), supplierSku: v.sku, supplierVariantId: v.vid, position: position++,
        },
      });
      created.variantIds.set(v.vid, pv.id);
      if (pv.stockQuantity > 0) await tx.stockMovement.create({ data: { productId, variantId: pv.id, change: pv.stockQuantity, quantityAfter: pv.stockQuantity, reason: 'ADMIN_SET', note: 'CJdropshipping import', adminUserId: actor.id } });
    }
    const synced = await syncProductFromVariants(tx, productId);
    const prod = await tx.product.findUniqueOrThrow({ where: { id: productId }, select: { name: true } });
    await recordAudit(tx, actor, {
      action: 'cj.import', entityType: 'Product', entityId: productId,
      summary: `${existingId ? `Added ${fresh.length} CJdropshipping variant(s) to` : `Imported from CJdropshipping and published`} "${prod.name}" (CJ ${p.pid})${input.reason ? ` ${input.reason}` : ''}: ${fresh.map(summary).join('; ')}.`,
    });
    created.productId = productId;
    return { id: productId, name: prod.name, price: Number(synced?.priceAmount ?? 0), stock: synced?.stockQuantity ?? 0, added: fresh.length };
  });

  // Copy images into the shop's own storage (never hot-linked). A failed image does not undo the import.
  const have = await prisma.productImage.count({ where: { productId: result.id } });
  let position = have;
  let images = 0;
  const save = async (url: string, alt: string): Promise<string | null> => {
    const bytes = await downloadImage(url);
    if (!bytes) return null;
    try {
      const saved = await saveImage(['products', result.id], bytes);
      const img = await prisma.productImage.create({ data: { productId: result.id, url: saved.url, alt, position: position++ } }).catch(async (e) => {
        await deleteUpload(saved.url).catch(() => undefined);
        throw e;
      });
      images++;
      return img.id;
    } catch {
      return null; // unsupported or oversized image: skipped
    }
  };
  if (have === 0) for (const url of [...new Set([plain ? fresh[0].image : null, ...p.images].filter((u): u is string => !!u))].slice(0, MAX_IMAGES)) await save(url, result.name);
  // Each new variant's own photo (when CJ has one), so choosing the option shows it.
  const seen = new Map<string, string>();
  for (const v of fresh) {
    const id = created.variantIds.get(v.vid);
    if (!id || !v.image) continue;
    const imageId = seen.get(v.image) ?? (position < 24 ? await save(v.image, `${result.name} – ${v.key ?? v.sku}`) : null);
    if (!imageId) continue;
    seen.set(v.image, imageId);
    await prisma.productVariant.update({ where: { id }, data: { imageId } });
  }
  return { ...result, images, variantIds: [...created.variantIds.values()] };
}

/** Imports one CJ variant (manual import from the CJ page). Kept for callers that import one at a time. */
export async function importCjVariant(input: { pid: string; vid: string; categoryId?: string | null; product?: CjProduct; reason?: string }, actor: AuditActor) {
  return importCjProduct({ pid: input.pid, vids: [input.vid], categoryId: input.categoryId, product: input.product, reason: input.reason }, actor);
}

export type SyncResult = { checked: number; priceChanged: number; stockChanged: number; failed: { name: string; error: string }[]; remaining: number };

/**
 * Updates price and stock of imported CJ listings from CJ (oldest-updated first, SYNC_BATCH per run to
 * respect CJ's one-request-per-second limit): products without variants, and each variant of products with
 * options (the product's price and stock then follow its variants). Prices use the current markup and USD rate.
 */
export async function syncCjProducts(actor: AuditActor): Promise<SyncResult> {
  const [settings, rate, supplierId] = await Promise.all([getCjSettings(), usdRate(), cjSupplierId()]);
  if (!rate) throw new ServiceError(409, 'Record a USD exchange rate on the Currency page first.');
  const plainWhere = { supplierId, supplierSku: { not: null }, status: { not: 'ARCHIVED' as const }, variants: { none: {} } };
  const variantWhere = { supplierSku: { not: null }, product: { supplierId, status: { not: 'ARCHIVED' as const } } };
  const [plainTotal, variantTotal, plain, variants] = await Promise.all([
    prisma.product.count({ where: plainWhere }),
    prisma.productVariant.count({ where: variantWhere }),
    prisma.product.findMany({ where: plainWhere, orderBy: { updatedAt: 'asc' }, take: SYNC_BATCH, select: { id: true, name: true, supplierSku: true, supplierVariantId: true, priceAmount: true, stockQuantity: true, updatedAt: true } }),
    prisma.productVariant.findMany({ where: variantWhere, orderBy: { updatedAt: 'asc' }, take: SYNC_BATCH, select: { id: true, productId: true, supplierSku: true, supplierVariantId: true, priceAmount: true, stockQuantity: true, updatedAt: true, options: true, product: { select: { name: true, optionNames: true } } } }),
  ]);
  type Unit = { kind: 'product' | 'variant'; id: string; productId: string; name: string; supplierSku: string; supplierVariantId: string | null; priceAmount: { toString(): string }; stockQuantity: number; updatedAt: Date };
  const units: Unit[] = [
    ...plain.map((p): Unit => ({ kind: 'product', id: p.id, productId: p.id, name: p.name, supplierSku: p.supplierSku!, supplierVariantId: p.supplierVariantId, priceAmount: p.priceAmount, stockQuantity: p.stockQuantity, updatedAt: p.updatedAt })),
    ...variants.map((v): Unit => ({ kind: 'variant', id: v.id, productId: v.productId, name: `${v.product.name} (${variantLabel(v.product.optionNames, parseOptions(v.options, v.product.optionNames))})`, supplierSku: v.supplierSku!, supplierVariantId: v.supplierVariantId, priceAmount: v.priceAmount, stockQuantity: v.stockQuantity, updatedAt: v.updatedAt })),
  ].sort((a, b) => a.updatedAt.getTime() - b.updatedAt.getTime()).slice(0, SYNC_BATCH);
  const result: SyncResult = { checked: 0, priceChanged: 0, stockChanged: 0, failed: [], remaining: Math.max(0, plainTotal + variantTotal - units.length) };
  // One CJ request per CJ product: its answer covers all its variants.
  const fetched = new Map<string, CjVariant>();
  for (const u of units) {
    try {
      let v = fetched.get(u.supplierSku);
      if (!v) {
        const cj = await getCjProduct({ variantSku: u.supplierSku });
        for (const x of cj.variants) fetched.set(x.sku, x);
        v = fetched.get(u.supplierSku);
      }
      if (!v) throw new Error('variant no longer offered');
      const price = cjSellingPriceNgn(v.costUsd, settings.markupPercent, rate.ngnPer);
      const stock = Math.min(v.stock, 1_000_000);
      const priceChanged = Number(u.priceAmount) !== price;
      const stockChanged = u.stockQuantity !== stock;
      const data = { priceAmount: price.toFixed(2), stockQuantity: stock, ...(u.supplierVariantId !== v.vid ? { supplierVariantId: v.vid } : {}) };
      await prisma.$transaction(async (tx) => {
        if (u.kind === 'product') await tx.product.update({ where: { id: u.id }, data });
        else await tx.productVariant.update({ where: { id: u.id }, data });
        if (stockChanged) await tx.stockMovement.create({ data: { productId: u.productId, variantId: u.kind === 'variant' ? u.id : null, change: stock - u.stockQuantity, quantityAfter: stock, reason: 'ADMIN_SET', note: 'CJdropshipping stock sync', adminUserId: actor.id } });
        if (u.kind === 'variant') await syncProductFromVariants(tx, u.productId);
        if (priceChanged) await recordAudit(tx, actor, { action: 'cj.price', entityType: 'Product', entityId: u.productId, summary: `CJ sync: price of "${u.name}" ₦${Number(u.priceAmount).toLocaleString('en-NG')} → ₦${price.toLocaleString('en-NG')} (cost US$${v!.costUsd.toFixed(2)} + ${settings.markupPercent}% at ₦${rate.ngnPer}/US$).` });
      });
      result.checked++;
      if (priceChanged) result.priceChanged++;
      if (stockChanged) result.stockChanged++;
    } catch (e) {
      result.failed.push({ name: u.name, error: e instanceof Error ? e.message : 'failed' });
      if (e instanceof CjError && e.cjCode === 429) break;
    }
  }
  return result;
}

export async function cjLinkedCount() {
  const s = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
  return s ? prisma.product.count({ where: { supplierId: s.id, OR: [{ supplierSku: { not: null } }, { variants: { some: { supplierSku: { not: null } } } }] } }) : 0;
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

export async function cjFreightForCart(items: { productId: string; variantId?: string | null; quantity: number }[], country: string): Promise<CjCartFreight> {
  const supplier = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
  if (!supplier) return { status: 'NONE' };
  const products = await prisma.product.findMany({
    where: { id: { in: items.map((i) => i.productId) }, supplierId: supplier.id },
    select: { id: true, supplierVariantId: true, variants: { where: { id: { in: items.map((i) => i.variantId).filter((v): v is string => !!v) } }, select: { id: true, supplierVariantId: true } } },
  });
  // Each line's CJ variant: the chosen variant's own vid, else the product's (products without variants).
  const byVid = new Map<string, number>();
  const ids = new Set<string>();
  for (const i of items) {
    const p = products.find((x) => x.id === i.productId);
    if (!p) continue;
    const vid = i.variantId ? p.variants.find((v) => v.id === i.variantId)?.supplierVariantId : p.supplierVariantId;
    if (!vid) continue;
    ids.add(p.id);
    byVid.set(vid, (byVid.get(vid) ?? 0) + i.quantity);
  }
  if (!byVid.size) return { status: 'NONE' };
  const productIds = [...ids];
  const lines = [...byVid].map(([vid, quantity]) => ({ vid, quantity })).sort((a, b) => a.vid.localeCompare(b.vid));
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
