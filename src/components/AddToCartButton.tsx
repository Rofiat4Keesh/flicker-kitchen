'use client';
import { useState } from 'react';
export default function AddToCartButton() {
  const [added, setAdded] = useState(false);
  return <button onClick={() => { setAdded(true); window.setTimeout(() => setAdded(false), 1600); }} className="rounded-full bg-flicker-green px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#123d32]">{added ? 'Added ✓' : 'Add to cart'}</button>;
}
