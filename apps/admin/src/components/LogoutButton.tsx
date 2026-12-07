'use client';
import { useState } from 'react';
import { BASE_PATH } from '@/lib/config';
import { api } from './api-client';

export default function LogoutButton({ className = 'fk-btn-secondary' }: { className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await api('/auth/logout', { method: 'POST' });
        window.location.assign(`${BASE_PATH}/login`);
      }}
    >
      {busy ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
