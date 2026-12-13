import { getVariantStock } from '@store/storefront-kit';
import { useAuth } from '@store/storefront-kit/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, catalog, getProductPage, type PrescriptionsView } from '../../lib/api';
import { config } from '../../lib/config';
import { buildShopData, type ShopData } from './shop-data';

export const shopKeys = {
  shop: ['shop'] as const,
  product: (handle: string) => ['product', handle] as const,
  prescriptions: ['prescriptions'] as const,
};

async function loadShop(): Promise<ShopData> {
  const db = catalog.db();
  const [cards, meta, cols, vars, stock] = await Promise.all([
    catalog.getFeaturedProducts(500),
    db.from('products').select('handle,created_at,published_at,rx_required,tags').eq('status', 'active'),
    db
      .from('collections')
      .select('handle,title,position,collection_products(position,products(handle,status))')
      .not('published_at', 'is', null)
      .order('position', { ascending: true })
      .order('title', { ascending: true }),
    db.from('variants').select('id,product_id,position,option1,option2,option3,price_amount,compare_at_amount').eq('is_active', true).order('position', { ascending: true }),
    getVariantStock(config.apiUrl),
  ]);
  return buildShopData({ cards, meta: meta.data ?? [], collections: cols.data ?? [], variants: vars.data ?? [], stock });
}

/** Every active product and collection (one snapshot, refreshed every minute). */
export function useShop() {
  return useQuery({ queryKey: shopKeys.shop, queryFn: loadShop, staleTime: 60_000 });
}

/** Search the snapshot by title and tags: instant and offline-friendly for a small catalogue. */
export function useSearch(query: string) {
  const shop = useShop();
  const [debounced, setDebounced] = useState(query);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim().toLowerCase()), 200);
    return () => clearTimeout(id);
  }, [query]);
  const results = useMemo(() => {
    if (debounced.length < 2 || !shop.data) return null;
    const words = debounced.split(/\s+/);
    return shop.data.products.filter((p) => {
      const hay = `${p.title} ${p.tags.join(' ')}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  }, [debounced, shop.data]);
  return { results, loading: shop.isLoading };
}

export function useProduct(handle: string) {
  return useQuery({ queryKey: shopKeys.product(handle), queryFn: () => getProductPage(handle) });
}

/** The customer's prescriptions and the store's prescription mode ('off' means no gate). */
export function usePrescriptions() {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: shopKeys.prescriptions,
    queryFn: () => api.request<PrescriptionsView>('/v1/prescriptions', { bearer: accessToken! }),
    enabled: !!accessToken,
  });
}

/** Whether checkout will ask for a prescription for Rx items (the store's gate is on). */
export function usePrescriptionGate(): boolean {
  const { data } = usePrescriptions();
  return !!data && data.mode !== 'off';
}
