import { permanentRedirect } from 'next/navigation';

/** Kept so existing links keep working; the content now lives in the managed policy page. */
export default function Page() {
  permanentRedirect('/policies/shipping');
}
