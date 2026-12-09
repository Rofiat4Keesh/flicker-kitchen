'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { FormMessage, TextField } from './form';
import { useTurnstile } from './Turnstile';

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const ts = useTurnstile('admin_login');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const res = await api('/auth/login', { json: { email: fd.get('email'), password: fd.get('password'), turnstileToken: ts.token } });
    setBusy(false);
    ts.reset();
    if (!res.ok) {
      setError(res.error);
      setFieldErrors(res.fieldErrors ?? {});
      return;
    }
    // Confirm the browser actually kept the session cookie (it silently drops Secure cookies on http://).
    const me = await api<{ mustChangePassword: boolean }>('/auth/me');
    if (!me.ok) {
      setError(
        window.location.protocol === 'http:'
          ? 'Your password was accepted, but the browser refused the sign-in cookie because this site uses http:// and the server requires HTTPS cookies (ADMIN_COOKIE_SECURE=true). Open the site over https://, or remove ADMIN_COOKIE_SECURE from the server settings.'
          : 'Your password was accepted, but the browser did not keep the sign-in cookie. Allow cookies for this site and try again.',
      );
      return;
    }
    router.replace(me.data.mustChangePassword ? '/change-password' : '/');
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <TextField label="Email" name="email" type="email" autoComplete="username" required error={fieldErrors.email} />
      <TextField label="Password" name="password" type="password" autoComplete="current-password" required error={fieldErrors.password} />
      {ts.widget}
      <FormMessage error={error} />
      <button type="submit" className="fk-btn-primary w-full py-2.5" disabled={busy || !ts.ready}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
