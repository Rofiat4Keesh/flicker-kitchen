import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    const products = await prisma.product.findMany({
      where: { status: 'ACTIVE' },
      include: { images: { orderBy: { position: 'asc' }, take: 1 }, category: true },
      orderBy: [{ isFeatured: 'desc' }, { createdAt: 'desc' }],
    });
    return NextResponse.json({ data: products });
  } catch {
    return NextResponse.json({ error: 'Product catalogue is not connected yet. Configure DATABASE_URL and run migrations.' }, { status: 503 });
  }
}
