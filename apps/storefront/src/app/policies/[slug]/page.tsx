import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import PageShell from '@/components/PageShell';
import LegalEntity from '@/components/LegalEntity';
import PolicyContent from '@/components/PolicyContent';
import { getPolicyPage } from '@/lib/policies';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const page = await getPolicyPage((await params).slug);
  return { title: page ? `${page.title} | FLICKER` : 'Policy | FLICKER', robots: page?.published ? undefined : { index: false }, alternates: page ? { canonical: `/policies/${page.slug}` } : undefined };
}

const fmt = (d: Date | null) => (d ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(d) : null);

export default async function PolicyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) notFound();
  const page = await getPolicyPage(slug);
  if (!page) notFound();
  const pub = page.published;
  return (
    <PageShell eyebrow="Policies" title={page.title} intro={pub ? <span data-testid="policy-effective">{`Effective ${fmt(pub.effectiveDate)} · Version ${pub.version}`}</span> : undefined}>
      {pub ? <PolicyContent body={pub.body} /> : (
        <div className="max-w-2xl space-y-3 rounded-2xl bg-white p-7 text-sm leading-7 text-stone-700 shadow-soft" data-testid="policy-unpublished">
          <p>This policy is being prepared and has not been published yet.</p>
          <p>If you have a question about it, please <Link href="/contact" className="font-semibold text-flicker-indigo underline">contact us</Link> at <a className="font-semibold text-flicker-indigo underline" href="mailto:contact@flickerkitchensyn.com">contact@flickerkitchensyn.com</a> or <a className="font-semibold text-flicker-indigo underline" href="tel:+2349071291351">+234 907 129 1351</a>.</p>
        </div>
      )}
      <LegalEntity />
      <p className="mt-6 text-sm"><Link href="/policies" className="font-semibold text-flicker-indigo underline">All policies</Link></p>
    </PageShell>
  );
}
