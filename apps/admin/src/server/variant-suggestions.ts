/**
 * Variant grouping suggestions. Separate shop listings that are really options of one product (for example
 * a CJdropshipping product imported earlier as one listing per colour) are found automatically and offered
 * to an admin. Nothing changes in the shop until an admin approves a suggestion; approving makes one
 * product with a variant per listing, keeping each listing's SKU, CJ mapping (SKU and vid), price, stock,
 * weight, size and photo. The other listings are archived and their pages redirect to the grouped product.
 */
import { prisma, type Prisma, type VariantSuggestionStatus } from '@flicker/db';
import { cleanOptionName, MAX_OPTION_NAMES, MAX_VARIANTS_PER_PRODUCT, optionKeyOf, optionProblem, optionsFromKeys, syncProductFromVariants, variantDescription, type VariantOptions } from '@flicker/db/variants';
import { recordAudit, type AuditActor } from './audit';
import { CJ_SUPPLIER_NAME } from './cj';
import { notFound, ServiceError } from './errors';

type Tx = Prisma.TransactionClient;
type Member = { id: string; name: string; createdAt: Date };
export type Proposal = { productId: string; options: VariantOptions }[];

/** "Steel Pan – Black" → base "Steel Pan", key "Black" (how listings were named when imported one per variant). */
const NAME_SPLIT = / [–—-] (?=[^–—]+$)/;
export function splitName(name: string): { base: string; key: string | null } {
  const m = NAME_SPLIT.exec(name);
  if (!m) return { base: name.trim(), key: null };
  return { base: name.slice(0, m.index).trim(), key: name.slice(m.index + m[0].length).trim() || null };
}

/** A listing that can be grouped: live, not grouped already, and not a product with variants. */
const groupable: Prisma.ProductWhereInput = { mergedIntoId: null, status: { not: 'ARCHIVED' }, variants: { none: {} } };

function commonPrefix(names: string[]) {
  let p = names[0] ?? '';
  for (const n of names) while (p && !n.startsWith(p)) p = p.slice(0, -1);
  return p.replace(/[\s–—-]+$/, '').trim();
}

/** Proposed title, option names and option values for a group of listings. */
export function proposeGroup(members: { id: string; name: string }[]) {
  const split = members.map((m) => splitName(m.name));
  const bases = new Set(split.map((s) => s.base.toLowerCase()));
  const sameBase = bases.size === 1 && split.every((s) => s.key);
  const title = sameBase ? split[0].base : commonPrefix(members.map((m) => m.name)) || members[0].name;
  const keys = members.map((m, i) => (sameBase ? split[i].key : m.name.slice(title.length).replace(/^[\s–—:-]+/, '').trim() || m.name));
  const { names, values } = optionsFromKeys(keys);
  const proposal: Proposal = members.map((m, i) => ({ productId: m.id, options: Object.fromEntries(names.map((n, k) => [n, values[i][k]])) }));
  // Two listings with the same values cannot both be options: number them so an admin can correct them.
  const seen = new Map<string, number>();
  for (const p of proposal) {
    const key = optionKeyOf(names, p.options);
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    if (n > 1) p.options[names[names.length - 1]] = `${p.options[names[names.length - 1]]} (${n})`;
  }
  return { title: title.slice(0, 200), optionNames: names, proposal };
}

/**
 * Looks for listings that belong together and saves new suggestions. Database only: it never calls CJ and
 * never changes a product. A group already suggested (approved, rejected or waiting) is not suggested again;
 * a waiting suggestion whose group has grown is replaced.
 */
export async function scanVariantSuggestions(actor?: AuditActor) {
  const cj = await prisma.supplier.findUnique({ where: { name: CJ_SUPPLIER_NAME }, select: { id: true } });
  const [candidates, byPid, byName] = await Promise.all([
    prisma.cjCandidate.findMany({ where: { status: 'APPROVED' }, select: { productIds: true } }),
    prisma.product.findMany({ where: { ...groupable, supplierProductId: { not: null } }, select: { id: true, supplierProductId: true } }),
    prisma.product.findMany({
      where: { ...groupable, OR: [{ supplierName: CJ_SUPPLIER_NAME }, ...(cj ? [{ supplierId: cj.id }] : [])], supplierVariantId: { not: null } },
      select: { id: true, name: true },
    }),
  ]);
  const links: { ids: string[]; source: string }[] = [];
  for (const c of candidates) if (c.productIds.length > 1) links.push({ ids: c.productIds, source: 'CJ_REVIEW' });
  const pidGroups = new Map<string, string[]>();
  for (const p of byPid) pidGroups.set(p.supplierProductId!, [...(pidGroups.get(p.supplierProductId!) ?? []), p.id]);
  for (const ids of pidGroups.values()) if (ids.length > 1) links.push({ ids, source: 'CJ_PRODUCT' });
  const nameGroups = new Map<string, string[]>();
  for (const p of byName) {
    const { base, key } = splitName(p.name);
    if (key) nameGroups.set(base.toLowerCase(), [...(nameGroups.get(base.toLowerCase()) ?? []), p.id]);
  }
  for (const ids of nameGroups.values()) if (ids.length > 1) links.push({ ids, source: 'CJ_NAME' });

  // Only listings that can still be grouped take part.
  const live = new Map<string, Member>((await prisma.product.findMany({ where: { ...groupable, id: { in: [...new Set(links.flatMap((l) => l.ids))] } }, select: { id: true, name: true, createdAt: true } })).map((p) => [p.id, p]));
  const parent = new Map<string, string>();
  const find = (x: string): string => { const p = parent.get(x) ?? x; if (p === x) return x; const r = find(p); parent.set(x, r); return r; };
  const sourceOf = new Map<string, string>();
  for (const l of links) {
    const ids = l.ids.filter((i) => live.has(i));
    if (ids.length < 2) continue;
    for (const i of ids) if (!sourceOf.has(i)) sourceOf.set(i, l.source);
    for (const i of ids.slice(1)) parent.set(find(i), find(ids[0]));
  }
  const groups = new Map<string, Member[]>();
  for (const id of sourceOf.keys()) groups.set(find(id), [...(groups.get(find(id)) ?? []), live.get(id)!]);

  let added = 0;
  let superseded = 0;
  for (const members of groups.values()) {
    if (members.length < 2 || members.length > MAX_VARIANTS_PER_PRODUCT) continue;
    members.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    const signature = members.map((m) => m.id).sort().join(',');
    if (await prisma.variantGroupSuggestion.findUnique({ where: { signature }, select: { id: true } })) continue;
    const { title, optionNames, proposal } = proposeGroup(members);
    const ids = members.map((m) => m.id);
    await prisma.$transaction(async (tx) => {
      const old = await tx.variantGroupSuggestion.updateMany({ where: { status: 'PENDING', productIds: { hasSome: ids } }, data: { status: 'SUPERSEDED', reviewNote: 'Replaced by a newer suggestion with more listings.' } });
      superseded += old.count;
      await tx.variantGroupSuggestion.create({ data: { signature, source: sourceOf.get(members[0].id)!, title, productIds: ids, optionNames, proposal: proposal as Prisma.InputJsonValue, parentProductId: ids[0] } });
    });
    added++;
  }
  if (actor && added) await recordAudit(prisma, actor, { action: 'product.variants.scan', entityType: 'VariantGroupSuggestion', entityId: null, summary: `Found ${added} new variant grouping suggestion(s) for review.` });
  return { added, superseded, pending: await prisma.variantGroupSuggestion.count({ where: { status: 'PENDING' } }) };
}

export async function listSuggestions(status: VariantSuggestionStatus) {
  const [rows, counts] = await Promise.all([
    prisma.variantGroupSuggestion.findMany({ where: { status }, orderBy: { createdAt: status === 'PENDING' ? 'asc' : 'desc' }, take: 50 }),
    prisma.variantGroupSuggestion.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(rows.flatMap((r) => r.productIds))] } },
    select: { id: true, name: true, slug: true, status: true, sku: true, supplierSku: true, supplierVariantId: true, priceAmount: true, priceCurrency: true, stockQuantity: true, mergedIntoId: true, images: { orderBy: { position: 'asc' }, take: 1, select: { url: true } }, _count: { select: { variants: true, orderItems: true } } },
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<VariantSuggestionStatus, number>>,
    items: rows.map((r) => ({ ...r, proposal: (r.proposal as Proposal) ?? [], products: r.productIds.map((id) => byId.get(id)).filter((p) => !!p) })),
  };
}

export type ApproveInput = { title: string; parentProductId: string; optionNames: string[]; proposal: Proposal; note?: string | null };

/** Groups the listings of a suggestion into one product with variants (see the file comment). */
export async function approveSuggestion(id: string, input: ApproveInput, actor: AuditActor) {
  const optionNames = input.optionNames.map(cleanOptionName).filter(Boolean);
  if (!optionNames.length || optionNames.length > MAX_OPTION_NAMES) throw new ServiceError(400, `Give 1 to ${MAX_OPTION_NAMES} option names.`, { optionNames: ['Required'] });
  if (new Set(optionNames.map((n) => n.toLowerCase())).size !== optionNames.length) throw new ServiceError(400, 'Option names must be different.', { optionNames: ['Duplicate'] });
  return prisma.$transaction(async (tx) => {
    const s = await tx.variantGroupSuggestion.findUnique({ where: { id } });
    if (!s) throw notFound('Suggestion');
    if (s.status !== 'PENDING') throw new ServiceError(409, 'This suggestion has already been reviewed.');
    const include = new Set(input.proposal.map((p) => p.productId));
    const ids = s.productIds.filter((p) => include.has(p));
    if (ids.length < 2) throw new ServiceError(400, 'Keep at least two listings in the group.');
    if (!ids.includes(input.parentProductId)) throw new ServiceError(400, 'Choose which listing becomes the grouped product.', { parentProductId: ['Required'] });
    const members = await tx.product.findMany({ where: { id: { in: ids } }, include: { images: { orderBy: { position: 'asc' } }, _count: { select: { variants: true } } } });
    for (const m of members) {
      if (m.mergedIntoId || m.status === 'ARCHIVED' || m._count.variants > 0) throw new ServiceError(409, `"${m.name}" has changed since this was suggested (archived, grouped or given options). Reject this suggestion and scan again.`);
    }
    if (members.length !== ids.length) throw new ServiceError(409, 'A listing in this group has been deleted. Reject this suggestion and scan again.');
    const options = new Map<string, VariantOptions>();
    const keys = new Set<string>();
    for (const pid of ids) {
      const raw = input.proposal.find((p) => p.productId === pid)!.options;
      const o: VariantOptions = Object.fromEntries(optionNames.map((n) => [n, String(raw[n] ?? '').trim()]));
      const problem = optionProblem(optionNames, o);
      const name = members.find((m) => m.id === pid)!.name;
      if (problem) throw new ServiceError(400, `"${name}": ${problem}`);
      const key = optionKeyOf(optionNames, o);
      if (keys.has(key)) throw new ServiceError(409, `Two listings have the same options (${variantDescription(optionNames, o)}). Give each one different values.`);
      keys.add(key);
      options.set(pid, o);
    }

    const parent = members.find((m) => m.id === input.parentProductId)!;
    const ordered = [parent, ...members.filter((m) => m.id !== parent.id).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())];
    const anyActive = members.some((m) => m.status === 'ACTIVE');
    const pids = new Set(members.map((m) => m.supplierProductId).filter(Boolean));
    const title = input.title.trim().slice(0, 200) || parent.name;
    await tx.product.update({
      where: { id: parent.id },
      data: { name: title, optionNames, sku: null, supplierSku: null, supplierVariantId: null, ...(pids.size === 1 ? { supplierProductId: [...pids][0] } : {}), ...(anyActive ? { status: 'ACTIVE' } : {}) },
    });
    let nextImage = (parent.images.at(-1)?.position ?? -1) + 1;
    for (const [position, m] of ordered.entries()) {
      let imageId = m.images[0]?.id ?? null;
      if (m.id !== parent.id) {
        // The listing's own main photo moves to the grouped product so its variant keeps it.
        if (imageId) await tx.productImage.update({ where: { id: imageId }, data: { productId: parent.id, position: nextImage++ } });
        await tx.product.update({ where: { id: m.id }, data: { status: 'ARCHIVED', mergedIntoId: parent.id, sku: null, stockQuantity: 0, isFeatured: false } });
        if (m.stockQuantity > 0) await tx.stockMovement.create({ data: { productId: m.id, change: -m.stockQuantity, quantityAfter: 0, reason: 'ADMIN_SET', note: `Stock moved to "${title}" (grouped as a variant).`, adminUserId: actor.id } });
        // Wishlists and reviews follow the listing, unless the customer already has one on the grouped product.
        const wish = await tx.wishlistItem.findMany({ where: { productId: m.id }, select: { customerId: true, createdAt: true } });
        if (wish.length) await tx.wishlistItem.createMany({ data: wish.map((w) => ({ customerId: w.customerId, productId: parent.id, createdAt: w.createdAt })), skipDuplicates: true });
        await tx.wishlistItem.deleteMany({ where: { productId: m.id } });
        const reviewed = (await tx.review.findMany({ where: { productId: parent.id }, select: { customerId: true } })).map((r) => r.customerId);
        await tx.review.updateMany({ where: { productId: m.id, customerId: { notIn: reviewed } }, data: { productId: parent.id } });
      }
      const o = options.get(m.id)!;
      const v = await tx.productVariant.create({
        data: {
          productId: parent.id, options: o, optionKey: optionKeyOf(optionNames, o), sku: m.sku, priceAmount: m.priceAmount, compareAtAmount: m.compareAtAmount, stockQuantity: m.stockQuantity,
          weightKg: m.weightKg, lengthCm: m.lengthCm, widthCm: m.widthCm, heightCm: m.heightCm, imageId, supplierSku: m.supplierSku, supplierVariantId: m.supplierVariantId,
          isActive: anyActive ? m.status === 'ACTIVE' : true, position, sourceProductId: m.id === parent.id ? null : m.id,
        },
      });
      if (m.id !== parent.id && m.stockQuantity > 0) await tx.stockMovement.create({ data: { productId: parent.id, variantId: v.id, change: m.stockQuantity, quantityAfter: m.stockQuantity, reason: 'ADMIN_SET', note: `Stock moved from "${m.name}" (grouped as a variant).`, adminUserId: actor.id } });
    }
    // The CJ review record now points at the grouped product.
    const reviews = await tx.cjCandidate.findMany({ where: { productIds: { hasSome: ids } }, select: { id: true, productIds: true } });
    for (const c of reviews) await tx.cjCandidate.update({ where: { id: c.id }, data: { productIds: [...new Set(c.productIds.map((p) => (ids.includes(p) ? parent.id : p)))] } });
    await syncProductFromVariants(tx, parent.id);
    await tx.variantGroupSuggestion.update({ where: { id }, data: { status: 'APPROVED', parentProductId: parent.id, productIds: ids, optionNames, proposal: ids.map((p) => ({ productId: p, options: options.get(p)! })), title, reviewNote: input.note?.trim() || null, reviewedByName: actor.name, reviewedAt: new Date() } });
    await tx.variantGroupSuggestion.updateMany({ where: { status: 'PENDING', id: { not: id }, productIds: { hasSome: ids } }, data: { status: 'SUPERSEDED', reviewNote: `Its listings were grouped into "${title}".` } });
    await recordAudit(tx, actor, {
      action: 'product.variants.group', entityType: 'Product', entityId: parent.id,
      summary: `Grouped ${ids.length} listings into "${title}" as variants (${optionNames.join(', ')}): ${ordered.map((m) => `"${m.name}" → ${variantDescription(optionNames, options.get(m.id)!)}${m.supplierSku ? ` [CJ SKU ${m.supplierSku}]` : ''}`).join('; ')}. The other listings were archived and redirect to it.`,
    });
    return { productId: parent.id, variants: ids.length };
  });
}

export async function rejectSuggestion(id: string, note: string | null | undefined, actor: AuditActor) {
  const s = await prisma.variantGroupSuggestion.findUnique({ where: { id } });
  if (!s) throw notFound('Suggestion');
  if (s.status !== 'PENDING') throw new ServiceError(409, 'This suggestion has already been reviewed.');
  await prisma.variantGroupSuggestion.update({ where: { id }, data: { status: 'REJECTED', reviewNote: note?.trim() || null, reviewedByName: actor.name, reviewedAt: new Date() } });
  await recordAudit(prisma, actor, { action: 'product.variants.reject', entityType: 'VariantGroupSuggestion', entityId: id, summary: `Rejected grouping "${s.title}" (${s.productIds.length} listings): they stay separate.${note ? ` Note: ${note}` : ''}` });
  return { id, status: 'REJECTED' as const };
}
