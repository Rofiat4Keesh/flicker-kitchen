/**
 * DEVELOPMENT / PREVIEW FIXTURES ONLY - never run against production.
 *
 *   DATABASE_URL=postgresql://.../flicker_preview npm run db:seed:demo
 *
 * Adds a few clearly-marked demo categories and products (SKU prefix "DEMO-", supplier
 * "DEMO FIXTURE") so the shop, cart and Admin Portal can be tried end to end. Safe to re-run:
 * existing demo rows are updated, nothing else is touched. Remove them in the Admin Portal
 * (or set them to Archived) before adding the real catalogue.
 */
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to load demo fixtures with NODE_ENV=production.');
  process.exit(1);
}

const prisma = new PrismaClient();
const img = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1200&q=85`;

const categories = [
  { slug: 'cookware-and-bakeware', name: 'Cookware & Bakeware', description: 'Cook, bake and create' },
  { slug: 'kitchen-appliances', name: 'Kitchen Appliances', description: 'Smart everyday cooking' },
  { slug: 'dining-and-serveware', name: 'Dining & Serveware', description: 'Make every meal special' },
  { slug: 'storage-and-organisation', name: 'Storage & Organisation', description: 'A place for everything' },
];

const products = [
  { slug: 'demo-ribbed-ceramic-dinner-set', name: 'Ribbed Ceramic Dinner Set', cat: 'dining-and-serveware', price: '68500', compareAt: '75000', stock: 12, featured: true, isNew: false, image: img('photo-1490312278390-ab64016e0aa9'), short: 'A timeless dinnerware set for everyday meals and special gatherings.' },
  { slug: 'demo-minimalist-electric-kettle', name: 'Minimalist Electric Kettle', cat: 'kitchen-appliances', price: '42500', compareAt: null, stock: 3, featured: true, isNew: true, image: img('photo-1594213114663-d94db9b1719a'), short: 'A clean, modern kettle designed for everyday convenience.' },
  { slug: 'demo-wood-and-silicone-utensil-set', name: 'Wood & Silicone Utensil Set', cat: 'cookware-and-bakeware', price: '18900', compareAt: null, stock: 25, featured: true, isNew: false, image: img('photo-1556911220-e15b29be8c8f'), short: 'Practical cooking tools with a warm, contemporary finish.' },
  { slug: 'demo-glass-pantry-storage-set', name: 'Glass Pantry Storage Set', cat: 'storage-and-organisation', price: '32000', compareAt: null, stock: 0, featured: true, isNew: true, image: img('photo-1603199506016-b9a594b593c0'), short: 'Bring calm and order to your pantry with reusable storage jars.' },
];

async function main() {
  const catIds: Record<string, string> = {};
  for (const c of categories) {
    const row = await prisma.category.upsert({ where: { slug: c.slug }, update: {}, create: { ...c, isActive: true } });
    catIds[c.slug] = row.id;
  }
  for (const p of products) {
    const data = {
      name: p.name,
      shortDescription: p.short,
      description: `${p.short}\n\n(Demo product for previewing the shop. Not a real listing.)`,
      sku: `DEMO-${p.slug.replace('demo-', '').slice(0, 40).toUpperCase()}`,
      priceAmount: p.price,
      compareAtAmount: p.compareAt,
      status: 'ACTIVE' as const,
      isFeatured: p.featured,
      isNewArrival: p.isNew,
      stockQuantity: p.stock,
      supplierName: 'DEMO FIXTURE',
      categoryId: catIds[p.cat],
    };
    const row = await prisma.product.upsert({ where: { slug: p.slug }, update: data, create: { slug: p.slug, ...data } });
    const hasImage = await prisma.productImage.count({ where: { productId: row.id } });
    if (!hasImage) await prisma.productImage.create({ data: { productId: row.id, url: p.image, alt: p.name, position: 0 } });
  }
  console.log(`Demo fixtures ready: ${categories.length} categories, ${products.length} products (SKU prefix DEMO-).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
