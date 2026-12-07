'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/**
 * Cart and wishlist kept in the browser (localStorage) until customer accounts and checkout exist.
 * Only product ids and quantities are stored here; prices always come from the server
 * (/api/cart/quote), so nothing the browser stores can change what a customer pays.
 */
export type CartItem = { productId: string; quantity: number };

const CART_KEY = 'fk_cart_v1';
const WISH_KEY = 'fk_wishlist_v1';
export const MAX_QTY = 20;

type Ctx = {
  ready: boolean;
  items: CartItem[];
  count: number;
  add: (productId: string, quantity?: number) => void;
  setQuantity: (productId: string, quantity: number) => void;
  remove: (productId: string) => void;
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
    .map((i) => ({ productId: i.productId.slice(0, 64), quantity: Math.min(MAX_QTY, i.quantity) }))
    .slice(0, 50);
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);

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
  useEffect(() => {
    if (ready) window.localStorage.setItem(WISH_KEY, JSON.stringify(wishlist));
  }, [wishlist, ready]);

  const add = useCallback((productId: string, quantity = 1) => {
    setItems((prev) => {
      const found = prev.find((i) => i.productId === productId);
      if (found) return prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(MAX_QTY, i.quantity + quantity) } : i));
      return [...prev, { productId, quantity: Math.min(MAX_QTY, quantity) }];
    });
  }, []);
  const setQuantity = useCallback((productId: string, quantity: number) => {
    setItems((prev) => (quantity <= 0 ? prev.filter((i) => i.productId !== productId) : prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.min(MAX_QTY, quantity) } : i))));
  }, []);
  const remove = useCallback((productId: string) => setItems((prev) => prev.filter((i) => i.productId !== productId)), []);
  const clear = useCallback(() => setItems([]), []);
  const toggleWish = useCallback((productId: string) => {
    setWishlist((prev) => (prev.includes(productId) ? prev.filter((x) => x !== productId) : [...prev, productId]));
  }, []);

  const value = useMemo<Ctx>(
    () => ({ ready, items, count: items.reduce((n, i) => n + i.quantity, 0), add, setQuantity, remove, clear, wishlist, toggleWish }),
    [ready, items, add, setQuantity, remove, clear, wishlist, toggleWish],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
