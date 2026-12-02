/**
 * Seller-of-record identity: who appears on the shipping label, the carrier manifest and the
 * GST invoice. Delhivery wants `seller_name`/`seller_gst_tin`/`seller_add` on every consignment,
 * and refuses e-waybill-bearing shipments (>₹50,000) without a GSTIN. Stored under the `seller`
 * settings key so staff can edit it without a redeploy.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { brand } from './brand';

export interface SellerIdentity {
  name: string;
  gstin: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  /** Where returns are delivered back to. Falls back to the pickup address when blank. */
  returnAddressLine1: string;
  returnCity: string;
  returnState: string;
  returnPincode: string;
}

export const DEFAULT_SELLER: SellerIdentity = {
  name: brand.name,
  gstin: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  pincode: '',
  phone: '',
  returnAddressLine1: '',
  returnCity: '',
  returnState: '',
  returnPincode: '',
};

export async function getSeller(): Promise<SellerIdentity> {
  if (!db) return DEFAULT_SELLER;
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'seller')).limit(1);
  return { ...DEFAULT_SELLER, ...((row?.value as Partial<SellerIdentity>) ?? {}) };
}

/** Return leg address — falls back to the forward pickup address when not separately configured. */
export function returnAddressOf(seller: SellerIdentity) {
  const useReturn = !!seller.returnAddressLine1 && !!seller.returnPincode;
  return {
    address: useReturn ? seller.returnAddressLine1 : [seller.addressLine1, seller.addressLine2].filter(Boolean).join(', '),
    city: useReturn ? seller.returnCity : seller.city,
    state: useReturn ? seller.returnState : seller.state,
    pincode: useReturn ? seller.returnPincode : seller.pincode,
  };
}

/**
 * GSTIN: 2-digit state code + 10-char PAN + entity code + a literal 'Z' + checksum character.
 * The 14th character is fixed as 'Z' by the spec, so anything else is a typo, not a variant.
 */
export function isValidGstin(gstin: string): boolean {
  return /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin.toUpperCase());
}
