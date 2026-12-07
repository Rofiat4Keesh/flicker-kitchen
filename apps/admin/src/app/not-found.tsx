import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center px-4">
      <div className="fk-card max-w-md text-center">
        <h1 className="text-2xl font-semibold text-flicker-indigo">Not found</h1>
        <p className="mt-2 text-sm text-stone-600">That record or page does not exist.</p>
        <Link href="/" className="fk-btn-primary mt-6">Back to dashboard</Link>
      </div>
    </main>
  );
}
