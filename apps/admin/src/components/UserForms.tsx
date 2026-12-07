'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from './api-client';
import { Checkbox, FormMessage, SelectField, TextField } from './form';

const MIN = 12;

export function CreateUserForm() {
  const router = useRouter();
  const blank = { email: '', name: '', role: 'STAFF', password: '' };
  const [v, setV] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setSuccess(null);
        const res = await api('/users', { json: v });
        setBusy(false);
        if (!res.ok) {
          setError(res.error);
          setFe(res.fieldErrors ?? {});
          return;
        }
        setFe({});
        setSuccess(`Admin user ${v.email} created. Share the temporary password with them securely.`);
        setV(blank);
        router.refresh();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Full name" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={fe.name} />
        <TextField label="Email" type="email" required autoComplete="off" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} error={fe.email} />
        <SelectField label="Role" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value })} error={fe.role} hint="Staff: products, categories, inventory, orders, customers. Owner: everything.">
          <option value="STAFF">Staff</option>
          <option value="OWNER">Owner</option>
        </SelectField>
        <TextField label="Temporary password" type="password" required autoComplete="new-password" minLength={MIN} hint={`At least ${MIN} characters.`} value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} error={fe.password} />
      </div>
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create admin user'}</button>
    </form>
  );
}

export function EditUserForm({ user, isSelf }: { user: { id: string; name: string; role: string; isActive: boolean }; isSelf: boolean }) {
  const router = useRouter();
  const [v, setV] = useState({ name: user.name, role: user.role, isActive: user.isActive });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setSuccess(null);
        const res = await api(`/users/${user.id}`, { method: 'PATCH', json: isSelf ? { name: v.name } : v });
        setBusy(false);
        if (!res.ok) {
          setError(res.error);
          setFe(res.fieldErrors ?? {});
          return;
        }
        setFe({});
        setSuccess('Admin user saved.');
        router.refresh();
      }}
    >
      <TextField label="Full name" required maxLength={120} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={fe.name} />
      <SelectField label="Role" value={v.role} disabled={isSelf} onChange={(e) => setV({ ...v, role: e.target.value })} hint={isSelf ? 'You cannot change your own role.' : 'Changing the role signs the user out.'}>
        <option value="STAFF">Staff</option>
        <option value="OWNER">Owner</option>
      </SelectField>
      <Checkbox label="Account active" hint={isSelf ? 'You cannot deactivate your own account.' : 'Inactive users cannot sign in and are signed out immediately.'} disabled={isSelf} checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
    </form>
  );
}

export function ResetPasswordForm({ userId }: { userId: string }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setSuccess(null);
        const res = await api(`/users/${userId}/password`, { json: { password } });
        setBusy(false);
        if (!res.ok) {
          setError(res.error);
          setFe(res.fieldErrors ?? {});
          return;
        }
        setFe({});
        setPassword('');
        setSuccess('Password reset. The user has been signed out everywhere.');
      }}
    >
      <TextField label="New password" type="password" autoComplete="new-password" required minLength={MIN} hint={`At least ${MIN} characters.`} value={password} onChange={(e) => setPassword(e.target.value)} error={fe.password} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-secondary" disabled={busy}>{busy ? 'Resetting…' : 'Reset password'}</button>
    </form>
  );
}

export function ChangeOwnPasswordForm() {
  const [v, setV] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string[]>>({});
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setSuccess(null);
        if (v.newPassword !== v.confirm) {
          setFe({ confirm: ['Passwords do not match.'] });
          return;
        }
        setBusy(true);
        const res = await api('/account/password', { json: { currentPassword: v.currentPassword, newPassword: v.newPassword } });
        setBusy(false);
        if (!res.ok) {
          setError(res.error);
          setFe(res.fieldErrors ?? {});
          return;
        }
        setFe({});
        setV({ currentPassword: '', newPassword: '', confirm: '' });
        setSuccess('Password changed. Your other sessions have been signed out.');
      }}
    >
      <TextField label="Current password" type="password" autoComplete="current-password" required value={v.currentPassword} onChange={(e) => setV({ ...v, currentPassword: e.target.value })} error={fe.currentPassword} />
      <TextField label="New password" type="password" autoComplete="new-password" required minLength={MIN} hint={`At least ${MIN} characters.`} value={v.newPassword} onChange={(e) => setV({ ...v, newPassword: e.target.value })} error={fe.newPassword} />
      <TextField label="Confirm new password" type="password" autoComplete="new-password" required value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} error={fe.confirm} />
      <FormMessage error={error} success={success} />
      <button type="submit" className="fk-btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
    </form>
  );
}
