/**
 * Branded placeholder tiles (public/placeholders/*.webp, 1600×1600): one text-free tile per catalogue category.
 * They are shown ONLY where a product or category has no photo, always with a "photo coming soon" label,
 * and are never saved as product images, so they can never be mistaken for real product photographs.
 */
export const PLACEHOLDER_KEYS = [
  'food-preparation', 'kitchen-storage', 'dining-tableware', 'bakeware-pastry', 'kitchen-appliances',
  'kitchen-textiles', 'cleaning-utility', 'home-organisation', 'coffee-tea', 'outdoor-entertaining',
] as const;

export function placeholderKey(category: string | null | undefined): string {
  const key = String(category ?? '').toLowerCase().replace(/&/g, ' ').replace(/organization/g, 'organisation').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return (PLACEHOLDER_KEYS as readonly string[]).includes(key) ? key : 'general';
}

export function placeholderImage(category: string | null | undefined, prefix = ''): string {
  return `${prefix}/placeholders/${placeholderKey(category)}.webp`;
}
