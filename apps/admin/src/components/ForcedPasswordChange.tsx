'use client';
import { BASE_PATH } from '@/lib/config';
import { ChangeOwnPasswordForm } from './UserForms';

export default function ForcedPasswordChange() {
  return <ChangeOwnPasswordForm onDone={() => setTimeout(() => window.location.assign(`${BASE_PATH}/`), 800)} />;
}
