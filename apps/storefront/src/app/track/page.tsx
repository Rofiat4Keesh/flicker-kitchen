import PageShell from '@/components/PageShell';
import TrackForm from '@/components/TrackForm';

export const metadata = { title: 'Track your order | FLICKER', description: 'Check the status of your Flicker Kitchen order with your order number and email address.' };

export default function TrackPage() {
  return (
    <PageShell eyebrow="Order tracking" title="Track your order" intro="Enter the order number from your confirmation and the email address you used at checkout.">
      <TrackForm />
    </PageShell>
  );
}
