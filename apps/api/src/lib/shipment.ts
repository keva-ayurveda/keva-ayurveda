/**
 * Turns an order into a carrier-ready consignment: real per-variant weights and dimensions,
 * seller-of-record identity, HSN. Shared by the forward booking and the reverse pickup so a
 * return is measured the same way the outbound parcel was.
 */
import { inArray } from 'drizzle-orm';
import { db, schema } from '@store/db';
import type { ShipmentDimensions, ShipmentLine, ShipmentSeller } from './carrier-types';
import { catalogProfile } from './catalog-profile';
import { getSeller, returnAddressOf } from './seller';

type OrderRow = typeof schema.orders.$inferSelect;
type OrderItemRow = typeof schema.orderItems.$inferSelect;

/** Applied when a variant predates the dimension columns or was imported without them. */
/** Used for variants with no weight/size set; comes from the store's catalogue profile. */
const FALLBACK = {
  weightGrams: catalogProfile.defaults.weightGrams,
  lengthCm: catalogProfile.defaults.parcelCm[0],
  breadthCm: catalogProfile.defaults.parcelCm[1],
  heightCm: catalogProfile.defaults.parcelCm[2],
};

/** Above this declared value (paise) carriers require an e-waybill number on the consignment. */
export const EWAYBILL_THRESHOLD_PAISE = 5_000_000;

export interface ShippingAddressJson {
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
  country?: string;
}

export interface PackageMetrics {
  weightGrams: number;
  dimensions: ShipmentDimensions;
  hsnCode: string | null;
  /** Variants still on fallback numbers — surfaced so staff can fix the catalogue. */
  estimatedVariantIds: string[];
}

/**
 * Parcel geometry for a set of lines. Items are modelled as stacked in one parcel: the footprint is
 * the largest item's and the heights add up. Stores shipping bulky or irregular goods should set
 * real per-product dimensions (the admin's Shipping section) rather than rely on this approximation.
 */
export async function measurePackage(
  lines: { variantId: string | null; quantity: number }[],
): Promise<PackageMetrics> {
  const ids = lines.map((l) => l.variantId).filter((id): id is string => !!id);
  const rows =
    ids.length && db
      ? await db.select().from(schema.variants).where(inArray(schema.variants.id, ids))
      : [];
  const byId = new Map(rows.map((v) => [v.id, v]));

  let weightGrams = 0;
  let maxLength = 0;
  let maxBreadth = 0;
  let totalHeight = 0;
  let hsnCode: string | null = null;
  const estimatedVariantIds: string[] = [];

  for (const line of lines) {
    const v = line.variantId ? byId.get(line.variantId) : undefined;
    if (line.variantId && (!v || v.weightGrams == null || v.lengthCm == null)) {
      estimatedVariantIds.push(line.variantId);
    }
    weightGrams += (v?.weightGrams ?? FALLBACK.weightGrams) * line.quantity;
    maxLength = Math.max(maxLength, v?.lengthCm ?? FALLBACK.lengthCm);
    maxBreadth = Math.max(maxBreadth, v?.breadthCm ?? FALLBACK.breadthCm);
    totalHeight += (v?.heightCm ?? FALLBACK.heightCm) * line.quantity;
    if (!hsnCode && v?.hsnCode) hsnCode = v.hsnCode;
  }

  return {
    weightGrams: Math.max(1, weightGrams),
    dimensions: {
      lengthCm: maxLength || FALLBACK.lengthCm,
      breadthCm: maxBreadth || FALLBACK.breadthCm,
      heightCm: totalHeight || FALLBACK.heightCm,
    },
    hsnCode,
    estimatedVariantIds,
  };
}

/** Seller block for the carrier payload, including the return leg destination. */
export async function sellerBlock(): Promise<ShipmentSeller> {
  const seller = await getSeller();
  const ret = returnAddressOf(seller);
  return {
    name: seller.name,
    gstin: seller.gstin || undefined,
    address: [seller.addressLine1, seller.addressLine2, seller.city, seller.state, seller.pincode]
      .filter(Boolean)
      .join(', ') || undefined,
    returnAddress: ret.address || undefined,
    returnCity: ret.city || undefined,
    returnState: ret.state || undefined,
    returnPincode: ret.pincode || undefined,
    returnPhone: seller.phone || undefined,
    returnName: seller.name,
  };
}

/** Last 10 digits of an Indian number; anything else is passed through unchanged. */
function carrierPhone(raw: string): string {
  const digits = (raw ?? '').replace(/\D/g, '');
  return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : raw;
}

export function consigneeFrom(order: OrderRow, addr: ShippingAddressJson) {
  return {
    name: addr.name,
    // Carriers expect a 10-digit Indian mobile; checkout now stores E.164 (+91XXXXXXXXXX).
    phone: carrierPhone(order.phone ?? addr.phone),
    email: order.email ?? null,
    addressLine1: addr.line1,
    addressLine2: addr.line2,
    city: addr.city,
    state: addr.state,
    pincode: addr.pincode,
    country: addr.country,
  };
}

export function describeItems(items: Pick<OrderItemRow, 'productTitle'>[]): string {
  return items.map((i) => i.productTitle).join(', ').slice(0, 500) || 'Order items';
}

/** Order lines as carrier invoice lines (rupees, tax included). */
export function shipmentLines(
  items: Pick<OrderItemRow, 'id' | 'productTitle' | 'variantTitle' | 'sku' | 'quantity' | 'unitPriceAmount' | 'hsnCode'>[],
): ShipmentLine[] {
  return items.map((i) => ({
    name: [i.productTitle, i.variantTitle].filter(Boolean).join(' - ').slice(0, 200),
    sku: (i.sku || i.id).slice(0, 50),
    units: i.quantity,
    sellingPrice: Math.round(i.unitPriceAmount) / 100,
    hsn: i.hsnCode,
  }));
}
