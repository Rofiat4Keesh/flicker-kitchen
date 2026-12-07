import Link from 'next/link';
import { notFound } from 'next/navigation';
import StockAdjustForm from '@/components/StockAdjustForm';
import { EmptyState, PageHeader, TableWrap } from '@/components/ui';
import { prisma } from '@flicker/db';
import { requireAdmin } from '@/lib/auth/current';
import { formatDate } from '@/lib/format';
import { stockHistory } from '@/server/inventory';

export const metadata = { title: 'Stock history' };

const REASON: Record<string, string> = { ORDER_PLACED: 'Order placed', ORDER_CANCELLED: 'Order cancelled (restocked)', ADMIN_INCREASE: 'Added by staff', ADMIN_DECREASE: 'Removed by staff', ADMIN_SET: 'Set by staff' };

export default async function StockHistoryPage({ params }: { params: Promise<{ productId: string }> }) {
  await requireAdmin('inventory:manage');
  const { productId } = await params;
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, sku: true, stockQuantity: true } });
  if (!product) notFound();
  const moves = await stockHistory(productId, 200);
  const adminIds = [...new Set(moves.map((m) => m.adminUserId).filter(Boolean))] as string[];
  const admins = new Map((await prisma.adminUser.findMany({ where: { id: { in: adminIds } }, select: { id: true, name: true } })).map((a) => [a.id, a.name]));
  return (
    <>
      <p className="mb-2 text-sm"><Link href="/inventory" className="fk-link">← Inventory</Link></p>
      <PageHeader title={`Stock history: ${product.name}`} description={`${product.sku ? `SKU ${product.sku} · ` : ''}In stock now: ${product.stockQuantity}. Stock held for sale on this site (supplier availability is tracked separately).`} actions={<StockAdjustForm productId={product.id} productName={product.name} />} />
      {moves.length === 0 ? <EmptyState title="No stock movements yet">Orders and staff adjustments will appear here.</EmptyState> : (
        <TableWrap caption="Stock movements (newest first)">
          <thead><tr><th scope="col">When</th><th scope="col">Reason</th><th scope="col" className="text-right">Change</th><th scope="col" className="text-right">Stock after</th><th scope="col">By / order</th><th scope="col">Note</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {moves.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">{formatDate(m.createdAt)}</td>
                <td>{REASON[m.reason] ?? m.reason}</td>
                <td className={`text-right tabular-nums font-semibold ${m.change < 0 ? 'text-[#9a4528]' : 'text-flicker-indigo'}`}>{m.change > 0 ? `+${m.change}` : m.change}</td>
                <td className="text-right tabular-nums">{m.quantityAfter}</td>
                <td>{m.order ? <Link className="fk-link" href={`/orders/${m.order.id}`}>{m.order.orderNumber}</Link> : m.adminUserId ? admins.get(m.adminUserId) ?? 'Staff' : '—'}</td>
                <td className="text-stone-600">{m.note ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
