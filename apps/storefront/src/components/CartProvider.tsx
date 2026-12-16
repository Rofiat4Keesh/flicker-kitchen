'use client';
import { CONSENT_CHANGED, hasConsent } from '@/lib/consent-client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Cart and wishlist kept in the browser (localStorage). Only product ids and quantities are stored;
 * prices always come from the server (/api/cart/quote and checkout), so nothing the browser stores
 * can change what a customer pays. For signed-in customers the wishlist is also saved to their
 * account: on load the local and saved lists are merged, and every change is saved.
 */
export type CartItem = { productId: string; variantId?: string; quantity: number };

/** One line per product and chosen variant: "productId" or "productId:variantId". */
export const cartKey = (i: { productId: string; variantId?: string | null }) => (i.variantId ? `${i.productId}:${i.variantId}` : i.productId);

const CART_KEY = 'fk_cart_v1';
const WISH_KEY = 'fk_wishlist_v1';
export const MAX_QTY = 20;

type Ctx = {
  ready: boolean;
  items: CartItem[];
  count: number;
  /** Adds a product, or one variant of it, to the cart. */
  add: (productId: string, quantity?: number, variantId?: string | null) => void;
  /** Quantity and removal take the line key (see cartKey); for products without variants that is the product id. */
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  /** A line whose product was grouped into another product follows it to that variant. */
  move: (fromKey: string, to: { productId: string; variantId: string }) => void;
  clear: () => void;
  wishlist: string[];
  toggleWish: (productId: string) => void;
};

const CartContext = createContext<Ctx | null>(null);

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function cleanItems(v: unknown): CartItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((i) => i && typeof i.productId === 'string' && Number.isInteger(i.quantity) && i.quantity > 0)
    .map((i) => ({ productId: i.productId.slice(0, 64), ...(typeof i.variantId === 'string' && i.variantId ? { variantId: i.variantId.slice(0, 64) } : {}), quantity: Math.min(MAX_QTY, i.quantity) }))
    .slice(0, 50);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    setItems(cleanItems(read(CART_KEY, [])));
    setWishlist(read<string[]>(WISH_KEY, []).filter((x) => typeof x === 'string').slice(0, 100));
    setReady(true);
    // Keep several open tabs in sync.
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) setItems(cleanItems(read(CART_KEY, [])));
      if (e.key === WISH_KEY) setWishlist(read<string[]>(WISH_KEY, []));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (ready) window.localStorage.setItem(CART_KEY, JSON.stringify(items));
  }, [items, ready]);
  // The wishlist is a functional (optional) feature: it is only stored on this device if the visitor
  // allowed functional cookies. Without consent it lasts for this page visit only, and is removed
  // from the device if consent is withdrawn.
  const [functionalOk, setFunctionalOk] = useState(false);
  useEffect(() => {
    const sync = () => setFunctionalOk(hasConsent('functional'));
    sync();
    window.addEventListener(CONSENT_CHANGED, sync);
    return () => window.removeEventListener(CONSENT_CHANGED, sync);
  }, []);
  useEffect(() => {
    if (!ready) return;
    if (functionalOk) window.localStorage.setItem(WISH_KEY, JSON.stringify(wishlist));
    else window.localStorage.removeItem(WISH_KEY);
  }, [wishlist, ready, functionalOk]);

  // Signed-in customers: merge the saved wishlist with this device's list once, then keep it saved.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      try {
        const me = await (await fetch('/api/account/me', { credentials: 'same-origin' })).json();
        if (!me?.data || cancelled) return;
        const saved = await (await fetch('/api/account/wishlist', { credentials: 'same-origin' })).json();
        if (cancelled) return;
        setWishlist((local) => [...new Set([...(saved?.data ?? []), ...local])].slice(0, 200));
        setSignedIn(true);
      } catch {
        /* offline or shop unavailable: keep the local list */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready]);
  useEffect(() => {
    if (!signedIn) return;
    const t = window.setTimeout(() => {
      fetch('/api/account/wishlist', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ productIds: wishlist }) }).catch(() => {});
    }, 400);
    return () => window.clearTimeout(t);
  }, [wishlist, signedIn]);

  const add = useCallback((productId: string, quantity = 1, variantId?: string | null) => {
    const key = cartKey({ productId, variantId });
    setItems((prev) => {
      const found = prev.find((i) => cartKey(i) === key);
      if (found) return prev.map((i) => (cartKey(i) === key ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + quantity) } : i));
      return [...prev, { productId, ...(variantId ? { variantId } : {}), quantity: Math.min(MAX_QTY, quantity) }];
    });
  }, []);
  const setQuantity = useCallback((key: string, quantity: number) => {
    setItems((prev) => (quantity <= 0 ? prev.filter((i) => cartKey(i) !== key) : prev.map((i) => (cartKey(i) === key ? { ...i, quantity: Math.min(MAX_QTY, quantity) } : i))));
  }, []);
  const remove = useCallback((key: string) => setItems((prev) => prev.filter((i) => cartKey(i) !== key)), []);
  const move = useCallback((fromKey: string, to: { productId: string; variantId: string }) => {
    setItems((prev) => {
      const from = prev.find((i) => cartKey(i) === fromKey);
      if (!from) return prev;
      const rest = prev.filter((i) => cartKey(i) !== fromKey);
      const key = cartKey(to);
      const found = rest.find((i) => cartKey(i) === key);
      if (found) return rest.map((i) => (cartKey(i) === key ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + from.quantity) } : i));
      return [...rest, { ...to, quantity: from.quantity }];
    });
  }, []);
  const clear = useCallback(() => setItems([]), []);
  const toggleWish = useCallback((productId: string) => {
    setWishlist((prev) => (prev.includes(productId) ? prev.filter((x) => x !== productId) : [...prev, productId]));
  }, []);

  const value = useMemo<Ctx>(
    () => ({ ready, items, count: items.reduce((n, i) => n + i.quantity, 0), add, setQuantity, remove, move, clear, wishlist, toggleWish }),
    [ready, items, add, setQuantity, remove, move, clear, wishlist, toggleWish],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
