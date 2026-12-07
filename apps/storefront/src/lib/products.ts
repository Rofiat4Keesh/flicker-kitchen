export type StoreProduct = {
  id: string; name: string; category: string; price: number; currency: 'NGN' | 'USD';
  image: string; tag?: string; description: string;
};

// Temporary display catalogue. Replace with Prisma-backed data after DATABASE_URL is configured.
export const products: StoreProduct[] = [
  { id: 'p1', name: 'Ribbed Ceramic Dinner Set', category: 'Dining & Serveware', price: 68500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1490312278390-ab64016e0aa9?auto=format&fit=crop&w=900&q=85', tag: 'Bestseller', description: 'A timeless dinnerware set for everyday meals and special gatherings.' },
  { id: 'p2', name: 'Minimalist Electric Kettle', category: 'Kitchen Appliances', price: 42500, currency: 'NGN', image: 'https://images.unsplash.com/photo-1594213114663-d94db9b1719a?auto=format&fit=crop&w=900&q=85', tag: 'Popular', description: 'A clean, modern kettle designed for everyday convenience.' },
  { id: 'p3', name: 'Wood & Silicone Utensil Set', category: 'Kitchen Gadgets', price: 18900, currency: 'NGN', image: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=900&q=85', description: 'Practical cooking tools with a warm, contemporary finish.' },
  { id: 'p4', name: 'Glass Pantry Storage Set', category: 'Storage & Organisation', price: 32000, currency: 'NGN', image: 'https://images.unsplash.com/photo-1603199506016-b9a594b593c0?auto=format&fit=crop&w=900&q=85', tag: 'New', description: 'Bring calm and order to your pantry with reusable storage jars.' },
];

export function formatPrice(amount: number, currency: 'NGN' | 'USD' = 'NGN') {
  return new Intl.NumberFormat(currency === 'NGN' ? 'en-NG' : 'en-US', {
    style: 'currency', currency, maximumFractionDigits: 0,
  }).format(amount);
}
