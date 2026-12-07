import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

// Public, customer-facing catalogue endpoint.
// Only customer-safe fields are selected: supplier details (supplierName, supplierSku)
// and exact stock levels (stockQuantity) are internal business data and are never exposed here.
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        slug: true,
        shortDescription: true,
        description: true,
        sku: true,
        priceAmount: true,
        priceCurrency: true,
        compareAtAmount: true,
        isFeatured: true,
        isNewArrival: true,
        images: { orderBy: { position: 'asc' }, take: 1, select: { id: true, url: true, alt: true, position: true } },
        category: { select: { id: true, name: true, slug: true } },
      },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json({ data: products });
  } catch {
    return NextResponse.json({ error: 'Product catalogue is not connected yet. Configure DATABASE_URL and run migrations.' }, { status: 503 });
  }
}
