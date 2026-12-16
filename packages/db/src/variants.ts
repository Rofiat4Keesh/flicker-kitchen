/**
 * Product variants, shared by the Storefront and the Admin Portal.
 *
 * A product may have variants (e.g. Colour × Size). Each variant has its own SKU, supplier mapping (CJ sku
 * and vid), price, stock, weight and image. A product WITHOUT variants works exactly as before.
 *
 * When a product has variants, its own price is the lowest active variant price and its stock is the
 * total of the active variants: `syncProductFromVariants` keeps them in step after every change, so
 * listings, search, sorting, low-stock reports and "in stock" badges keep working unchanged.
 */
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = Prisma.TransactionClient | PrismaClient;

export const MAX_OPTION_NAMES = 3;
export const MAX_VARIANTS_PER_PRODUCT = 100;
export const MAX_OPTION_LENGTH = 60;

export type VariantOptions = Record<string, string>;

const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();

/** British spelling and capitalisation for common option names ("color" → "Colour"). */
export function cleanOptionName(name: string): string {
  const t = tidy(name).slice(0, 40);
  const lower = t.toLowerCase();
  if (lower === 'color' || lower === 'colour' || lower === 'colors' || lower === 'colours') return 'Colour';
  if (lower === 'size' || lower === 'sizes') return 'Size';
  if (lower === 'style') return 'Style';
  if (lower === 'material') return 'Material';
  if (lower === 'design' || lower === 'pattern') return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Reads stored option values, keeping only the product's option names (in order). */
export function parseOptions(json: unknown, names: string[]): VariantOptions {
  const src = json && typeof json === 'object' && !Array.isArray(json) ? (json as Record<string, unknown>) : {};
  const out: VariantOptions = {};
  for (const n of names) out[n] = typeof src[n] === 'string' ? tidy(src[n] as string).slice(0, MAX_OPTION_LENGTH) : '';
  return out;
}

/** Normalised key of an option combination: the same combination can exist once per product. */
export function optionKeyOf(names: string[], options: VariantOptions): string {
  return names.map((n) => tidy(options[n] ?? '').toLowerCase()).join('|');
}

/** Short label for customers and order lines, e.g. "Red / L". */
export function variantLabel(names: string[], options: VariantOptions): string {
  return names.map((n) => options[n]).filter(Boolean).join(' / ');
}

/** Long label, e.g. "Colour: Red · Size: L". */
export function variantDescription(names: string[], options: VariantOptions): string {
  return names.filter((n) => options[n]).map((n) => `${n}: ${options[n]}`).join(' · ');
}

/** Checks option names and values; returns a message for the first problem, or null. */
export function optionProblem(names: string[], options: VariantOptions): string | null {
  if (!names.length) return 'Add at least one option name (for example Colour or Size).';
  for (const n of names) {
    const v = tidy(options[n] ?? '');
    if (!v) return `Enter a value for "${n}".`;
    if (v.length > MAX_OPTION_LENGTH) return `"${n}" can be at most ${MAX_OPTION_LENGTH} characters.`;
  }
  return null;
}

/**
 * Keeps a product's own price, compare-at price and stock in step with its variants. Products without
 * variants are not touched. With no active variant, stock is 0 and the price is the lowest of all.
 */
export async function syncProductFromVariants(db: Db, productId: string) {
  const variants = await db.productVariant.findMany({ where: { productId }, select: { priceAmount: true, compareAtAmount: true, stockQuantity: true, isActive: true } });
  if (!variants.length) return null;
  const active = variants.filter((v) => v.isActive);
  const pool = active.length ? active : variants;
  const cheapest = pool.reduce((a, b) => (Number(b.priceAmount) < Number(a.priceAmount) ? b : a));
  const stock = active.reduce((n, v) => n + v.stockQuantity, 0);
  const compareAt = cheapest.compareAtAmount && Number(cheapest.compareAtAmount) > Number(cheapest.priceAmount) ? cheapest.compareAtAmount : null;
  return db.product.update({ where: { id: productId }, data: { priceAmount: cheapest.priceAmount, compareAtAmount: compareAt, stockQuantity: Math.min(stock, 1_000_000_000) }, select: { id: true, priceAmount: true, stockQuantity: true } });
}

// ---------------------------------------------------------------------------
// Working out option names and values from supplier variant keys (e.g. CJ "Black-XL")
// ---------------------------------------------------------------------------

const COLOURS = new Set('black white red blue green yellow orange pink purple violet grey gray silver gold brown beige khaki navy cream ivory rose wine teal turquoise transparent clear multicolor multicolour colorful colourful champagne coffee apricot mint sky lake rosegold bronze copper'.split(' '));
const MATERIALS = new Set('wood wooden bamboo steel stainless plastic silicone glass ceramic porcelain iron aluminium aluminum copper cotton linen marble stone acrylic nylon rubber cast'.split(' '));
const SIZE_RE = /^(xxs|xs|s|m|l|xl|xxl|xxxl|[2-6]xl|small|medium|large|mini|big|extra large|\d+(\.\d+)?\s*(mm|cm|m|in|inch|inches|ml|l|oz|g|kg|pcs|pc|pieces|piece|qt|quart|liter|litre|"|')?(\s*[x×*]\s*\d+(\.\d+)?\s*(mm|cm|m|in|inch)?)*)$/i;

function kindOf(value: string): 'Colour' | 'Size' | 'Material' | null {
  const words = value.toLowerCase().split(/[\s/]+/).filter(Boolean);
  if (SIZE_RE.test(value.trim())) return 'Size';
  if (words.length && words.every((w) => COLOURS.has(w) || w === 'light' || w === 'dark')) return 'Colour';
  if (words.some((w) => MATERIALS.has(w))) return 'Material';
  return null;
}

/** Option name for one column of values: Colour, Size or Material when every value fits, else a fallback. */
export function guessOptionName(values: string[], fallback: string): string {
  const kinds = values.map(kindOf);
  const first = kinds[0];
  if (first && kinds.every((k) => k === first)) return first;
  // Mostly one kind (e.g. "Black", "White", "Wood grain"): still a colour or design choice.
  const colours = kinds.filter((k) => k === 'Colour').length;
  if (colours && colours >= Math.ceil(values.length / 2)) return 'Colour';
  return fallback;
}

/**
 * Splits supplier variant keys into option values. `keyNames` is the supplier's own option names when it
 * sends them (CJ "productKeyEn", e.g. "Color-Size"). Keys are split on "-" only when every key splits
 * into the same number of parts; otherwise each key is one value ("Type").
 */
export function optionsFromKeys(keys: (string | null)[], keyNames?: string | null): { names: string[]; values: string[][] } {
  const clean = keys.map((k) => tidy(k ?? ''));
  const supplierNames = keyNames ? keyNames.split('-').map(cleanOptionName).filter(Boolean) : [];
  const parts = clean.map((k) => k.split('-').map(tidy).filter(Boolean));
  const n = parts[0]?.length ?? 0;
  const even = n >= 2 && n <= MAX_OPTION_NAMES && parts.every((p) => p.length === n) && (!supplierNames.length || supplierNames.length === n);
  const values = even ? parts : clean.map((k) => [k || 'Standard']);
  const columns = values[0]?.length ?? 1;
  const names: string[] = [];
  for (let i = 0; i < columns; i++) {
    const col = values.map((v) => v[i]);
    const given = even && supplierNames[i] ? supplierNames[i] : !even && supplierNames.length === 1 ? supplierNames[0] : null;
    let name = given ?? guessOptionName(col, columns === 1 ? 'Type' : i === 0 ? 'Type' : i === 1 ? 'Design' : 'Option');
    while (names.includes(name)) name = `${name} ${names.length + 1}`;
    names.push(name);
  }
  return { names, values };
}
