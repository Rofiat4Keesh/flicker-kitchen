'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api-client';
import { btnDark, btnOutline, btnPrimary, Field, FormMessage } from './Field';
import { useTurnstile } from './Turnstile';

type FE = Record<string, string[]>;

function useForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<FE>({});
  return { busy, setBusy, error, setError, success, setSuccess, fe, setFe };
}

/** Only allow redirects back into this site (no open redirect). */
function safeNext(next?: string | null) {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/account';
}

export function LoginForm({ next }: { next?: string | null }) {
  const f = useForm();
  const ts = useTurnstile('customer_login');
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      f.setBusy(true); f.setError(null);
      const res = await api('/api/account/login', { json: { email: fd.get('email'), password: fd.get('password'), turnstileToken: ts.token } });
      f.setBusy(false);
      ts.reset();
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      window.location.assign(safeNext(next));
    }}>
      <Field label="Email" name="email" type="email" autoComplete="email" required error={f.fe.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" required error={f.fe.password} />
      {ts.widget}
      <FormMessage error={f.error} />
      <button className={`${btnPrimary} w-full`} disabled={f.busy || !ts.ready}>{f.busy ? 'Signing in…' : 'Sign in'}</button>
      <p className="text-center text-sm text-stone-600"><Link href="/account/forgot" className="font-semibold text-flicker-indigo underline">Forgot your password?</Link></p>
    </form>
  );
}

export function RegisterForm({ next }: { next?: string | null }) {
  const f = useForm();
  const ts = useTurnstile('customer_register');
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (fd.get('password') !== fd.get('confirm')) { f.setFe({ confirm: ['Passwords do not match.'] }); return; }
      f.setBusy(true); f.setError(null);
      const res = await api('/api/account/register', { json: { firstName: fd.get('firstName'), lastName: fd.get('lastName'), email: fd.get('email'), phone: fd.get('phone'), password: fd.get('password'), turnstileToken: ts.token } });
      f.setBusy(false);
      ts.reset();
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      window.location.assign(safeNext(next));
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" name="firstName" autoComplete="given-name" required error={f.fe.firstName} />
        <Field label="Last name" name="lastName" autoComplete="family-name" required error={f.fe.lastName} />
      </div>
      <Field label="Email" name="email" type="email" autoComplete="email" required error={f.fe.email} />
      <Field label="Phone (optional)" name="phone" type="tel" autoComplete="tel" error={f.fe.phone} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" required hint="At least 10 characters." error={f.fe.password} />
      <Field label="Confirm password" name="confirm" type="password" autoComplete="new-password" required error={f.fe.confirm} />
      <p className="text-xs leading-5 text-stone-500">By creating an account you agree to our <Link href="/policies/terms" className="underline">Terms</Link> and <Link href="/policies/privacy" className="underline">Privacy Policy</Link>.</p>
      {ts.widget}
      <FormMessage error={f.error} />
      <button className={`${btnPrimary} w-full`} disabled={f.busy || !ts.ready}>{f.busy ? 'Creating account…' : 'Create account'}</button>
    </form>
  );
}

export function ProfileForm({ initial }: { initial: { firstName: string; lastName: string; phone: string } }) {
  const f = useForm();
  const [v, setV] = useState(initial);
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault(); f.setBusy(true); f.setError(null); f.setSuccess(null);
      const res = await api('/api/account/profile', { method: 'PATCH', json: v });
      f.setBusy(false);
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      f.setFe({}); f.setSuccess('Profile saved.');
    }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" required value={v.firstName} onChange={(e) => setV({ ...v, firstName: e.target.value })} error={f.fe.firstName} />
        <Field label="Last name" required value={v.lastName} onChange={(e) => setV({ ...v, lastName: e.target.value })} error={f.fe.lastName} />
      </div>
      <Field label="Phone" type="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} error={f.fe.phone} />
      <FormMessage error={f.error} success={f.success} />
      <button className={btnDark} disabled={f.busy}>{f.busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}

export function PasswordForm() {
  const f = useForm();
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget; const fd = new FormData(form);
      if (fd.get('newPassword') !== fd.get('confirm')) { f.setFe({ confirm: ['Passwords do not match.'] }); return; }
      f.setBusy(true); f.setError(null); f.setSuccess(null);
      const res = await api('/api/account/password', { json: { currentPassword: fd.get('currentPassword'), newPassword: fd.get('newPassword') } });
      f.setBusy(false);
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      form.reset(); f.setFe({}); f.setSuccess('Password changed. You have been signed out on other devices.');
    }}>
      <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required error={f.fe.currentPassword} />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" required hint="At least 10 characters." error={f.fe.newPassword} />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required error={f.fe.confirm} />
      <FormMessage error={f.error} success={f.success} />
      <button className={btnOutline} disabled={f.busy}>{f.busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const f = useForm();
  const ts = useTurnstile('password_reset');
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      if (fd.get('password') !== fd.get('confirm')) { f.setFe({ confirm: ['Passwords do not match.'] }); return; }
      f.setBusy(true); f.setError(null);
      const res = await api('/api/account/reset', { json: { token, password: fd.get('password'), turnstileToken: ts.token } });
      f.setBusy(false);
      ts.reset();
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      f.setSuccess('Your password has been set. You can now sign in.');
    }}>
      <Field label="New password" name="password" type="password" autoComplete="new-password" required hint="At least 10 characters." error={f.fe.password} />
      <Field label="Confirm new password" name="confirm" type="password" autoComplete="new-password" required error={f.fe.confirm} />
      {!f.success && ts.widget}
      <FormMessage error={f.error} success={f.success} />
      {f.success ? <Link href="/account/login" className={btnPrimary}>Sign in</Link> : <button className={btnPrimary} disabled={f.busy || !ts.ready}>{f.busy ? 'Saving…' : 'Set new password'}</button>}
    </form>
  );
}

export function ForgotForm() {
  const f = useForm();
  const ts = useTurnstile('password_forgot');
  return (
    <form noValidate className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      f.setBusy(true); f.setError(null);
      const res = await api('/api/account/forgot', { json: { email: fd.get('email'), turnstileToken: ts.token } });
      f.setBusy(false);
      ts.reset();
      if (!res.ok) { f.setError(res.error); f.setFe(res.fieldErrors ?? {}); return; }
      f.setSuccess('If an account exists for that email, we have sent a link to choose a new password. It works once and expires in 24 hours. Check your spam folder if it does not arrive within a few minutes.');
    }}>
      <Field label="Email" name="email" type="email" autoComplete="email" required error={f.fe.email} />
      {!f.success && ts.widget}
      <FormMessage error={f.error} success={f.success} />
      {!f.success && <button className={`${btnPrimary} w-full`} disabled={f.busy || !ts.ready}>{f.busy ? 'Sending…' : 'Email me a reset link'}</button>}
    </form>
  );
}

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={btnOutline} disabled={busy} onClick={async () => {
      setBusy(true);
      await api('/api/account/logout', { method: 'POST' });
      window.location.assign('/');
    }}>{busy ? 'Signing out…' : 'Sign out'}</button>
  );
}
