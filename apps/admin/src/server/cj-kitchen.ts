/**
 * CJdropshipping → kitchen utensils only, with admin review before anything is published.
 *
 *  1. Which CJ products count as kitchen utensils is decided by CJ's own category tree
 *     (GET /product/getCategory): staff choose the third-level categories (a suggestion is computed from the
 *     live tree; nothing is hard-coded because CJ's category ids are only known from CJ).
 *  2. "Find new kitchen utensils" (button, and each scheduled automation run) lists products in those
 *     categories (GET /product/listV2?categoryId=…) and stores them as review candidates. Every product is
 *     checked again against the chosen categories using the categoryId CJ returns for it.
 *  3. Candidates are NOT products: the Storefront cannot show them. An admin approves (imports the product
 *     with images, stock and price, and publishes it) or rejects. Automation never approves.
 */
import { prisma, type CjCandidateStatus, type Prisma } from '@flicker/db';
import { recordAudit, type AuditActor } from './audit';
import { CJ_SUPPLIER_NAME, cjCall, cjConfigured, cjSellingPriceNgn, getCjProduct, getCjSettings, importCjVariant, searchCj, usdRate, type CjProduct } from './cj';
import { notFound, ServiceError } from './errors';

export const KITCHEN_SETTING = 'cj.kitchen';
const SCAN_SETTING = 'cj.kitchenScan';
/** Variants imported per approved product (each variant becomes one shop product, as with manual import). */
export const MAX_VARIANTS_PER_APPROVAL = 10;
export const REVIEW_PAGE_SIZE = 24;

export type CjCategory = { id: string; name: string; second: string; first: string };
export type KitchenSelection = { categories: CjCategory[]; source: 'saved' | 'suggested' | 'unavailable'; error?: string; savedByName?: string };

// ---------------------------------------------------------------------------
// CJ category tree
// ---------------------------------------------------------------------------

let treeCache: { at: number; tree: CjCategory[] } | null = null;
const TREE_TTL_MS = 6 * 3600_000;
export const resetCjCategoryCache = () => { treeCache = null; };

/** CJ's category tree, flattened to third-level categories (documented shape of /product/getCategory). */
export async function cjCategoryTree(): Promise<CjCategory[]> {
  if (treeCache && Date.now() - treeCache.at < TREE_TTL_MS) return treeCache.tree;
  type Raw = { categoryFirstName?: string; categoryFirstList?: { categorySecondName?: string; categorySecondList?: { categoryId?: string; categoryName?: string }[] }[] }[];
  const data = await cjCall<Raw>('GET', '/product/getCategory');
  const tree: CjCategory[] = [];
  for (const f of Array.isArray(data) ? data : []) {
    for (const s of f.categoryFirstList ?? []) {
      for (const t of s.categorySecondList ?? []) {
        if (t.categoryId && t.categoryName) tree.push({ id: String(t.categoryId), name: String(t.categoryName), second: String(s.categorySecondName ?? ''), first: String(f.categoryFirstName ?? '') });
      }
    }
  }
  if (!tree.length) throw new ServiceError(502, 'CJdropshipping returned no product categories.');
  treeCache = { at: Date.now(), tree };
  return tree;
}

/** Second-level groups shown in the category picker (the kitchen area of CJ's catalogue). */
export const KITCHEN_AREA = /kitchen|cook|bak(e|ing)|dining|utensil/i;
const UTENSIL = /utensil|tool|gadget|cookware|bakeware|baking|knife|knives|cutlery|flatware|cutting board|chopping|spatula|turner|whisk|ladle|tongs?\b|peeler|grater|slicer|opener|measur|colander|strainer|sieve|\bpots?\b|\bpans?\b|skillet|wok|kitchen accessor/i;
const NOT_UTENSIL = /appliance|electric|furniture|faucet|sink|cabinet|storage|organi[sz]er|textile|towel|apron|decor|lighting|curtain|\bbar\b|drinkware|wine/i;

/** In the kitchen area of CJ's catalogue (what the picker offers and what may be saved). */
export const isKitchenCategory = (c: CjCategory) => KITCHEN_AREA.test(c.second) || KITCHEN_AREA.test(c.name);

/** Suggested kitchen-utensil categories: utensil-type third-level categories in the kitchen area, or named as utensils anywhere. */
export function suggestKitchenCategories(tree: CjCategory[]): CjCategory[] {
  return tree.filter((c) => !NOT_UTENSIL.test(c.name) && ((KITCHEN_AREA.test(c.second) && UTENSIL.test(c.name)) || /utensil|kitchen (tool|gadget)|cookware|bakeware/i.test(c.name)));
}

/** The chosen kitchen-utensil categories: saved by staff, otherwise the suggestion from the live tree. */
export async function getKitchenSelection(): Promise<KitchenSelection> {
  const row = await prisma.storeSetting.findUnique({ where: { key: KITCHEN_SETTING } });
  const saved = row?.value as { categories?: CjCategory[] } | undefined;
  if (saved?.categories?.length) return { categories: saved.categories, source: 'saved', savedByName: row!.updatedByName };
  if (!cjConfigured()) return { categories: [], source: 'unavailable', error: 'CJdropshipping is not connected yet (CJ_API_KEY).' };
  try {
    return { categories: suggestKitchenCategories(await cjCategoryTree()), source: 'suggested' };
  } catch (e) {
    return { categories: [], source: 'unavailable', error: e instanceof Error ? e.message : 'CJ categories could not be loaded.' };
  }
}

export async function saveKitchenSelection(ids: string[], actor: AuditActor) {
  const tree = await cjCategoryTree();
  const chosen = [...new Set(ids)].map((id) => tree.find((c) => c.id === id)).filter((c): c is CjCategory => !!c);
  if (!chosen.length) throw new ServiceError(400, 'Choose at least one CJ category for kitchen utensils.');
  if (chosen.length !== new Set(ids).size) throw new ServiceError(400, 'Some categories are not in CJdropshipping’s current category list. Reload the page and try again.');
  const outside = chosen.filter((c) => !isKitchenCategory(c));
  if (outside.length) throw new ServiceError(400, `Only kitchen categories can be chosen. Not kitchen: ${outside.map((c) => c.name).join(', ')}.`);
  await prisma.$transaction(async (tx) => {
    await tx.storeSetting.upsert({ where: { key: KITCHEN_SETTING }, create: { key: KITCHEN_SETTING, value: { categories: chosen }, updatedByName: actor.name }, update: { value: { categories: chosen }, updatedByName: actor.name } });
    await recordAudit(tx, actor, { action: 'cj.kitchen.categories', entityType: 'Setting', entityId: KITCHEN_SETTING, summary: `Kitchen-utensil CJ categories: ${chosen.map((c) => c.name).join(', ')}.` });
  });
  return getKitchenSelection();
}

/** Refuses a CJ product that is not in a chosen kitchen-utensil category (used by approval and manual import). */
export async function assertKitchenProduct(p: CjProduct) {
  const sel = await getKitchenSelection();
  if (!sel.categories.length) throw new ServiceError(409, `Choose the kitchen-utensil CJ categories first${sel.error ? ` (${sel.error})` : ''}.`);
  if (!p.categoryId || !sel.categories.some((c) => c.id === p.categoryId)) {
    throw new ServiceError(409, `“${p.name}” is not in a kitchen-utensil category${p.category ? ` (CJ category: ${p.category})` : ''}. Only kitchen utensils are sold in this shop.`);
  }
}

// ---------------------------------------------------------------------------
// Finding candidates
// ---------------------------------------------------------------------------

export type RefreshResult = { categories: number; fetched: number; added: number; updated: number; outside: number; failed: { category: string; error: string }[] };

/**
 * Lists products in each chosen category (pagesPerCategory × 100 per run, continuing where the last run
 * stopped) and stores new ones as Pending. Existing candidates get fresh name/image/price; their review
 * status is never changed (a rejected product stays rejected).
 */
export async function refreshKitchenCandidates(actor: AuditActor, opts: { pagesPerCategory?: number } = {}): Promise<RefreshResult> {
  if (!cjConfigured()) throw new ServiceError(409, 'CJdropshipping is not connected yet: CJ_API_KEY is not set on the Admin service.');
  const sel = await getKitchenSelection();
  if (!sel.categories.length) throw new ServiceError(409, `No kitchen-utensil categories are chosen${sel.error ? ` (${sel.error})` : ''}.`);
  const allowed = new Set(sel.categories.map((c) => c.id));
  const scanRow = await prisma.storeSetting.findUnique({ where: { key: SCAN_SETTING } });
  const cursor = { ...((scanRow?.value ?? {}) as Record<string, number>) };
  const pages = Math.min(10, Math.max(1, opts.pagesPerCategory ?? 2));
  const r: RefreshResult = { categories: sel.categories.length, fetched: 0, added: 0, updated: 0, outside: 0, failed: [] };
  const now = new Date();
  for (const cat of sel.categories) {
    let page = Math.max(1, cursor[cat.id] ?? 1);
    try {
      for (let i = 0; i < pages; i++) {
        const res = await searchCj({ categoryId: cat.id, page, size: 100 });
        for (const item of res.items) {
          r.fetched++;
          // CJ says which third-level category each product is in: anything outside the chosen ones is dropped.
          if (!item.categoryId || !allowed.has(item.categoryId)) { r.outside++; continue; }
          const data = { name: item.name.slice(0, 300) || item.sku, sku: item.sku.slice(0, 100), image: item.image, costUsd: item.costUsd.slice(0, 40), cjCategoryId: item.categoryId, cjCategoryName: item.category ?? sel.categories.find((c) => c.id === item.categoryId)?.name ?? null, lastSeenAt: now };
          const existing = await prisma.cjCandidate.findUnique({ where: { pid: item.pid }, select: { id: true } });
          if (existing) { await prisma.cjCandidate.update({ where: { id: existing.id }, data }); r.updated++; }
          else { await prisma.cjCandidate.create({ data: { pid: item.pid, ...data } }).catch(() => undefined); r.added++; }
        }
        page = page >= res.pageCount ? 1 : page + 1;
        if (page === 1) break; // reached the end of this category: start again from page 1 next time
      }
      cursor[cat.id] = page;
    } catch (e) {
      r.failed.push({ category: cat.name, error: e instanceof Error ? e.message : 'failed' });
    }
  }
  await prisma.storeSetting.upsert({ where: { key: SCAN_SETTING }, create: { key: SCAN_SETTING, value: cursor, updatedByName: actor.name }, update: { value: cursor, updatedByName: actor.name } });
  await recordAudit(prisma, actor, { action: 'cj.kitchen.refresh', entityType: 'CjCandidate', entityId: null, summary: `Looked for kitchen utensils in ${r.categories} CJ categor${r.categories === 1 ? 'y' : 'ies'}: ${r.added} new for review, ${r.updated} refreshed${r.outside ? `, ${r.outside} outside the chosen categories ignored` : ''}${r.failed.length ? `, ${r.failed.length} failed` : ''}. Nothing was published.` });
  return r;
}

// ---------------------------------------------------------------------------
// Review
// ---------------------------------------------------------------------------

export async function listCandidates(q: { status: CjCandidateStatus; categoryId?: string | null; search?: string | null; page: number }) {
  const where: Prisma.CjCandidateWhereInput = { status: q.status };
  if (q.categoryId) where.cjCategoryId = q.categoryId;
  if (q.search) where.OR = [{ name: { contains: q.search, mode: 'insensitive' } }, { sku: { contains: q.search, mode: 'insensitive' } }];
  const [items, total, grouped] = await Promise.all([
    prisma.cjCandidate.findMany({ where, orderBy: q.status === 'PENDING' ? [{ firstSeenAt: 'desc' }, { name: 'asc' }] : [{ reviewedAt: 'desc' }], skip: (q.page - 1) * REVIEW_PAGE_SIZE, take: REVIEW_PAGE_SIZE }),
    prisma.cjCandidate.count({ where }),
    prisma.cjCandidate.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const counts: Record<CjCandidateStatus, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0 };
  for (const g of grouped) counts[g.status] = g._count._all;
  return { items, total, pageCount: Math.max(1, Math.ceil(total / REVIEW_PAGE_SIZE)), counts };
}

/** Shop price the customer would see for a CJ list price (lowest price of a range), or null without a USD rate. */
export async function priceHelper() {
  const [settings, rate] = await Promise.all([getCjSettings(), usdRate()]);
  return (costUsd: string) => {
    const cost = Number(String(costUsd).split(/[–-]/)[0]);
    return rate && cost > 0 ? { ngn: cjSellingPriceNgn(cost, settings.markupPercent, rate.ngnPer), from: /[–-]/.test(costUsd) } : null;
  };
}

export type ReviewOutcome = { id: string; name: string; ok: boolean; message: string; productIds?: string[] };

async function approveOne(id: string, shopCategoryId: string | null, actor: AuditActor): Promise<ReviewOutcome> {
  const c = await prisma.cjCandidate.findUnique({ where: { id } });
  if (!c) throw notFound('Product for review');
  if (c.status === 'APPROVED') return { id, name: c.name, ok: true, message: 'Already approved.', productIds: c.productIds };
  if (c.status === 'REJECTED') return { id, name: c.name, ok: false, message: 'Rejected: move it back to review first.' };
  try {
    const p = await getCjProduct({ pid: c.pid });
    await assertKitchenProduct(p);
    const supplier = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
    const ids: string[] = [];
    for (const v of p.variants.slice(0, MAX_VARIANTS_PER_APPROVAL)) {
      const existing = supplier ? await prisma.product.findFirst({ where: { supplierId: supplier.id, supplierSku: v.sku }, select: { id: true } }) : null;
      if (existing) { ids.push(existing.id); continue; }
      const made = await importCjVariant({ pid: p.pid, vid: v.vid, categoryId: shopCategoryId, product: p, reason: 'after kitchen-utensil review' }, actor);
      ids.push(made.id);
    }
    if (!ids.length) return { id, name: c.name, ok: false, message: 'CJdropshipping has no variants for this product any more.' };
    await prisma.$transaction(async (tx) => {
      await tx.cjCandidate.update({ where: { id }, data: { status: 'APPROVED', productIds: ids, reviewedByName: actor.name, reviewedAt: new Date(), reviewNote: null } });
      await recordAudit(tx, actor, { action: 'cj.review.approve', entityType: 'CjCandidate', entityId: id, summary: `Approved kitchen utensil “${c.name}” (CJ ${c.pid}): ${ids.length} product(s) published.` });
    });
    return { id, name: c.name, ok: true, message: `Published ${ids.length} product(s).`, productIds: ids };
  } catch (e) {
    return { id, name: c.name, ok: false, message: e instanceof Error ? e.message : 'Could not import from CJdropshipping.' };
  }
}

/** Approve (import and publish), reject, or move back to review. One result per product; one failure does not stop the others. */
export async function reviewCandidates(ids: string[], action: 'approve' | 'reject' | 'reopen', opts: { shopCategoryId?: string | null; note?: string | null }, actor: AuditActor): Promise<ReviewOutcome[]> {
  if (opts.shopCategoryId && !(await prisma.category.findUnique({ where: { id: opts.shopCategoryId }, select: { id: true } }))) throw new ServiceError(400, 'Shop category not found.');
  const out: ReviewOutcome[] = [];
  for (const id of [...new Set(ids)]) {
    if (action === 'approve') { out.push(await approveOne(id, opts.shopCategoryId ?? null, actor)); continue; }
    const c = await prisma.cjCandidate.findUnique({ where: { id } });
    if (!c) throw notFound('Product for review');
    if (c.status === 'APPROVED') { out.push({ id, name: c.name, ok: false, message: 'Already published: unpublish it from the Products page instead.' }); continue; }
    const status = action === 'reject' ? 'REJECTED' : 'PENDING';
    await prisma.$transaction(async (tx) => {
      await tx.cjCandidate.update({ where: { id }, data: { status, reviewNote: action === 'reject' ? opts.note?.trim().slice(0, 500) || null : null, reviewedByName: action === 'reject' ? actor.name : null, reviewedAt: action === 'reject' ? new Date() : null } });
      await recordAudit(tx, actor, { action: action === 'reject' ? 'cj.review.reject' : 'cj.review.reopen', entityType: 'CjCandidate', entityId: id, summary: action === 'reject' ? `Rejected “${c.name}” (CJ ${c.pid})${opts.note?.trim() ? `: ${opts.note.trim().slice(0, 200)}` : ''}.` : `Moved “${c.name}” (CJ ${c.pid}) back to review.` });
    });
    out.push({ id, name: c.name, ok: true, message: action === 'reject' ? 'Rejected.' : 'Back in review.' });
  }
  return out;
}

/** A manual import from the CJ product page counts as approval of its review candidate, if there is one. */
export async function markCandidateImported(pid: string, productId: string, actor: AuditActor) {
  const c = await prisma.cjCandidate.findUnique({ where: { pid } });
  if (!c || c.status === 'APPROVED') {
    if (c) await prisma.cjCandidate.update({ where: { id: c.id }, data: { productIds: [...new Set([...c.productIds, productId])] } });
    return;
  }
  await prisma.cjCandidate.update({ where: { id: c.id }, data: { status: 'APPROVED', productIds: [...new Set([...c.productIds, productId])], reviewedByName: actor.name, reviewedAt: new Date(), reviewNote: null } });
}

export async function pendingCandidateCount() {
  return prisma.cjCandidate.count({ where: { status: 'PENDING' } });
}
