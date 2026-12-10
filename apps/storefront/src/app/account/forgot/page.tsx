import { smtpStatus } from '@flicker/db/smtp';
import { ForgotForm } from '@/components/AccountForms';
import PageShell from '@/components/PageShell';

export const metadata = { title: 'Forgot password | FLICKER' };
export const dynamic = 'force-dynamic';

const support = (
  <p><strong>Email:</strong> <a className="font-semibold text-flicker-indigo underline" href="mailto:contact@flickerkitchensyn.com?subject=Password%20reset">contact@flickerkitchensyn.com</a><br /><strong>Phone:</strong> <a className="font-semibold text-flicker-indigo underline" href="tel:+2349071291351">+234 907 129 1351</a></p>
);

export default function ForgotPage() {
  const emailOn = smtpStatus().enabled;
  return (
    <PageShell narrow eyebrow="Account help" title="Forgot your password?">
      <div className="space-y-4 rounded-2xl bg-white p-6 text-sm leading-6 text-stone-700 shadow-soft">
        {emailOn ? (
          <>
            <p>Enter the email address on your account and we will email you a one-time link to choose a new password.</p>
            <ForgotForm />
            <p className="text-xs text-stone-500">Need help? Contact us instead:</p>
            {support}
          </>
        ) : (
          <>
            <p>Automatic reset emails are not switched on yet. To reset your password, contact our support team from the email address on your account. After confirming it is you, we will send you a one-time link (valid for 24 hours) to choose a new password.</p>
            {support}
          </>
        )}
        <p className="text-xs text-stone-500">We will never ask for your password.</p>
      </div>
    </PageShell>
  );
}
