import Link from 'next/link';

export const metadata = { title: 'Access denied' };

export default function Forbidden() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="fk-card max-w-md text-center">
        <h1 className="text-2xl font-semibold text-flicker-indigo">Access denied</h1>
        <p className="mt-2 text-sm text-stone-600">Your role does not have permission to open that page. Ask an Owner if you need access.</p>
        <Link href="/" className="fk-btn-primary mt-6">Back to dashboard</Link>
      </div>
    </main>
  );
}
