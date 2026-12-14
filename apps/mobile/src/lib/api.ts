import { createCatalog, createStoreApi, type ProductDetail } from '@store/storefront-kit';
import { brand } from '../brand';
import { config } from './config';

/** The engine API client: the same one the website uses. */
export const api = createStoreApi({ baseUrl: config.apiUrl, mediaBaseUrl: config.mediaBaseUrl });

/** Public catalogue reads straight from Supabase (anon key, RLS limits to published rows). */
export const catalog = createCatalog({
  supabaseUrl: config.supabaseUrl,
  supabaseAnonKey: config.supabaseAnonKey,
  brandName: brand.name,
});

export const mediaUrl = api.mediaUrl;

/** `GET /v1/products/:handle`: the product page payload, which includes `rxRequired`. */
export type ProductPage = ProductDetail & { rxRequired: boolean; description: string | null };

export const getProductPage = (handle: string) => api.request<ProductPage>(`/v1/products/${encodeURIComponent(handle)}`);

export interface CustomerPrescription {
  id: string;
  status: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  reviewedAt: string | null;
  validUntil: string | null;
  rejectionReason: string | null;
  orderId: string | null;
  orderNumber?: string | null;
  usable: boolean;
}

export interface PrescriptionsView {
  mode: 'off' | 'upload' | 'approved';
  items: CustomerPrescription[];
}
