/**
 * Shiprocket shipping adapter — REST over https://apiv2.shiprocket.in/v1/external, no SDK.
 * Shiprocket is an aggregator: one booking is handed to whichever courier the account's rules
 * pick (Delhivery, Blue Dart, Xpressbees…), or to SHIPROCKET_COURIER_ID when that is set.
 *
 * Degrades gracefully: without SHIPROCKET_EMAIL/SHIPROCKET_PASSWORD `shiprocketConfigured` is false
 * and lib/carrier.ts falls back to another carrier or to manual fulfilment.
 *
 *   SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD  an API user (panel → Settings → API → Create API User),
 *                                           not the panel login. The password is shown only once.
 *   SHIPROCKET_PICKUP_LOCATION              the pickup address *nickname*, exactly as in the panel
 *   SHIPROCKET_COURIER_ID                   optional: always book this courier (else account rules)
 *   SHIPROCKET_CHANNEL_ID                   optional: attach orders to a custom channel
 *
 * Reference: Shiprocket's Postman collection behind apidocs.shiprocket.in. Their API often answers
 * HTTP 200 with a failure in the body, so every call checks the body, not just the status.
 */
import type {
  CarrierDeliveryStatus,
  CarrierLabel,
  CarrierTracking,
  CreateShipmentInput,
  CreateShipmentResult,
  PincodeServiceability,
} from './carrier-types';

const BASE = (process.env.SHIPROCKET_BASE_URL ?? 'https://apiv2.shiprocket.in/v1/external').replace(/\/$/, '');
const email = process.env.SHIPROCKET_EMAIL?.trim();
const password = process.env.SHIPROCKET_PASSWORD;
const courierId = Number(process.env.SHIPROCKET_COURIER_ID) || undefined;
const channelId = process.env.SHIPROCKET_CHANNEL_ID?.trim() || undefined;

export const shiprocketConfigured = !!email && !!password;
export const shiprocketPickupLocation: string | null = process.env.SHIPROCKET_PICKUP_LOCATION?.trim() || null;

/* ---- auth: a JWT valid for 10 days; refreshed after 9, or on the first 401 ---------------- */

let token: { value: string; at: number } | null = null;
const TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000;

async function login(): Promise<string> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!res.ok || !data.token) {
    throw new Error(`shiprocket_login_failed: ${res.status} ${data.message ?? ''}`.trim());
  }
  token = { value: data.token, at: Date.now() };
  return data.token;
}

async function authToken(): Promise<string> {
  if (token && Date.now() - token.at < TOKEN_TTL_MS) return token.value;
  return login();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

/** One API call. Retries once with a fresh token on 401. Returns status + parsed body. */
async function call(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown,
  retried = false,
): Promise<{ status: number; data: Json }> {
  if (!shiprocketConfigured) throw new Error('shiprocket_not_configured');
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await authToken()}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && !retried) {
    token = null;
    return call(method, path, body, true);
  }
  const text = await res.text();
  let data: Json = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 500) };
  }
  return { status: res.status, data };
}

function failure(code: string, status: number, data: Json): Error {
  // 422s carry {message, errors:{field:[...]}}; surface both so staff see what to fix.
  const detail = data?.errors ? `${data.message ?? ''} ${JSON.stringify(data.errors)}` : (data?.message ?? JSON.stringify(data));
  return new Error(`${code}: ${status} ${String(detail).slice(0, 600)}`);
}

/* ---- pickup location: its PIN is the origin for serviceability -------------------------- */

let pickupPin: { value: string | null; at: number } | null = null;

/** PIN of the configured pickup location, read from the account (cached for a day). */
async function pickupPincode(): Promise<string | null> {
  if (pickupPin && Date.now() - pickupPin.at < 24 * 60 * 60 * 1000) return pickupPin.value;
  const { status, data } = await call('GET', '/settings/company/pickup');
  if (status >= 400) throw failure('shiprocket_pickup_lookup_failed', status, data);
  const list: Json[] = data?.data?.shipping_address ?? [];
  const wanted = (shiprocketPickupLocation ?? '').trim().toLowerCase();
  const match =
    list.find((p) => String(p.pickup_location ?? '').trim().toLowerCase() === wanted) ??
    list.find((p) => p.is_primary_location) ??
    list[0];
  const value = match?.pin_code ? String(match.pin_code) : null;
  pickupPin = { value, at: Date.now() };
  return value;
}

/* ---- serviceability ------------------------------------------------------------------- */

async function couriersFor(origin: string, pincode: string, cod: 0 | 1): Promise<Json[] | null> {
  const qs = new URLSearchParams({
    pickup_postcode: origin,
    delivery_postcode: pincode,
    cod: String(cod),
    weight: '0.5',
  });
  const { status, data } = await call('GET', `/courier/serviceability/?${qs}`);
  // "No courier serviceable" comes back as a 404-ish body, sometimes under HTTP 200.
  if (status === 404 || data?.status === 404) return [];
  if (status >= 400) throw failure('shiprocket_serviceability_failed', status, data);
  return data?.data?.available_courier_companies ?? [];
}

/** Is a PIN deliverable from our pickup location, and does any courier there collect cash? */
export async function checkPincodeServiceability(pincode: string): Promise<PincodeServiceability | null> {
  const origin = await pickupPincode();
  if (!origin) throw new Error('shiprocket_pickup_location_not_found');
  const [prepaid, cod] = await Promise.all([couriersFor(origin, pincode, 0), couriersFor(origin, pincode, 1)]);
  const any = [...(prepaid ?? []), ...(cod ?? [])];
  if (!any.length) return null;
  const first = any[0] ?? {};
  return {
    pin: Number(pincode),
    city: String(first.city ?? ''),
    district: String(first.city ?? ''),
    stateCode: String(first.state ?? ''),
    cod: (cod ?? []).some((c) => Number(c.cod) === 1),
    prepaid: (prepaid ?? []).length > 0,
    pickup: true,
  };
}

/* ---- booking -------------------------------------------------------------------------- */

/** The store's own address, for Shiprocket's mandatory billing email when the buyer has none. */
function storeEmail(): string | undefined {
  const raw = process.env.EMAIL_REPLY_TO || process.env.EMAIL_FROM || '';
  return raw.match(/[^\s<>]+@[^\s<>]+/)?.[0];
}

/**
 * Shiprocket refuses an order_id it has seen before, cancelled ones included, so each booking gets
 * a short suffix. Staff can still search the panel by our order number (it's the prefix).
 */
function bookingRef(orderNumber: string): string {
  return `${orderNumber}-${Date.now().toString(36).slice(-5)}`.slice(0, 50);
}

function orderDate(d?: Date): string {
  const t = d ?? new Date();
  // IST wall-clock "yyyy-mm-dd HH:mm", the format their examples use.
  const ist = new Date(t.getTime() + 330 * 60 * 1000);
  return ist.toISOString().slice(0, 16).replace('T', ' ');
}

function parcel(input: CreateShipmentInput) {
  const dims = input.dimensions;
  return {
    length: Math.max(1, dims?.lengthCm ?? 10),
    breadth: Math.max(1, dims?.breadthCm ?? 10),
    height: Math.max(1, dims?.heightCm ?? 5),
    weight: Math.max(0.05, Math.round(input.weightGrams) / 1000),
  };
}

function items(input: CreateShipmentInput) {
  if (input.lines?.length) {
    return input.lines.map((l) => ({
      name: l.name,
      sku: l.sku,
      units: l.units,
      selling_price: l.sellingPrice,
      ...(l.hsn ? { hsn: l.hsn } : {}),
    }));
  }
  // No per-line detail: one line carrying the whole order.
  return [
    {
      name: input.productsDescription.slice(0, 200) || 'Order items',
      sku: input.orderNumber,
      units: 1,
      selling_price: input.totalAmount,
      ...(input.hsnCode ? { hsn: input.hsnCode } : {}),
    },
  ];
}

/** Packs Shiprocket's order id and shipment id into one stored reference. */
function packRef(orderId: unknown, shipmentId: unknown): string {
  return `${orderId}:${shipmentId}`;
}

function unpackRef(ref: string | null | undefined): { orderId: string | null; shipmentId: string | null } {
  const [orderId, shipmentId] = (ref ?? '').split(':');
  return { orderId: orderId || null, shipmentId: shipmentId || null };
}

/** Assigns an AWB to a created shipment; the wallet is charged here. */
async function assignAwb(shipmentId: unknown, isReturn: boolean) {
  const { status, data } = await call('POST', '/courier/assign/awb', {
    shipment_id: Number(shipmentId),
    ...(courierId ? { courier_id: courierId } : {}),
    ...(isReturn ? { is_return: 1 } : {}),
  });
  const awb = data?.response?.data?.awb_code;
  if (status >= 400 || Number(data?.awb_assign_status) !== 1 || !awb) {
    throw failure('shiprocket_awb_failed', status, data);
  }
  return { awb: String(awb), courierName: (data.response.data.courier_name as string) ?? null };
}

/** Undo a half-made booking so a failed AWB doesn't leave a stray order in the panel. */
async function cancelOrder(orderId: unknown): Promise<void> {
  await call('POST', '/orders/cancel', { ids: [Number(orderId)] }).catch(() => undefined);
}

export async function createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult> {
  if (!shiprocketPickupLocation) throw new Error('shiprocket_pickup_location_not_configured');
  const c = input.consignee;
  const body = {
    order_id: bookingRef(input.orderNumber),
    order_date: orderDate(input.orderDate),
    pickup_location: shiprocketPickupLocation,
    ...(channelId ? { channel_id: channelId } : {}),
    billing_customer_name: c.name,
    billing_last_name: '',
    billing_address: c.addressLine1,
    billing_address_2: c.addressLine2 ?? '',
    billing_city: c.city.slice(0, 30),
    billing_pincode: Number(c.pincode),
    billing_state: c.state,
    billing_country: c.country ?? 'India',
    billing_email: c.email || storeEmail() || '',
    billing_phone: c.phone,
    shipping_is_billing: true,
    order_items: items(input),
    payment_method: input.paymentMode,
    sub_total: input.paymentMode === 'COD' ? input.codAmount : input.totalAmount,
    ...parcel(input),
    ...(input.ewaybillNumber ? { ewaybill_no: input.ewaybillNumber } : {}),
    ...(input.seller?.name ? { reseller_name: input.seller.name } : {}),
  };

  const created = await call('POST', '/orders/create/adhoc', body);
  const orderId = created.data?.order_id;
  const shipmentId = created.data?.shipment_id;
  if (created.status >= 400 || !orderId || !shipmentId) {
    throw failure('shiprocket_order_failed', created.status, created.data);
  }

  let assigned: { awb: string; courierName: string | null };
  try {
    assigned = await assignAwb(shipmentId, false);
  } catch (err) {
    await cancelOrder(orderId);
    throw err;
  }

  // Ask the courier to collect. Not fatal: the AWB is already paid for, and staff can request the
  // pickup from the panel; the booking result says so.
  let notice: string | null = null;
  const pickup = await call('POST', '/courier/generate/pickup', { shipment_id: [Number(shipmentId)] }).catch(
    (err: unknown) => ({ status: 0, data: { message: String(err) } }),
  );
  if (pickup.status >= 400 || pickup.status === 0 || !pickup.data?.pickup_status) {
    notice = 'Pickup was not requested automatically. Request it in the Shiprocket panel.';
  }

  return {
    waybill: assigned.awb,
    trackingUrl: `https://shiprocket.co/tracking/${assigned.awb}`,
    carrierRef: packRef(orderId, shipmentId),
    courierName: assigned.courierName,
    notice,
  };
}

/**
 * Reverse pickup for a return: the customer is the pickup address, our return address (seller
 * block) is where it is delivered. Returns are always prepaid.
 */
export async function createReversePickup(input: CreateShipmentInput): Promise<CreateShipmentResult> {
  const s = input.seller;
  if (!s?.returnPincode || !s.returnAddress) throw new Error('shiprocket_return_address_not_configured');
  const c = input.consignee;
  const body = {
    order_id: bookingRef(input.orderNumber),
    order_date: orderDate(input.orderDate),
    ...(channelId ? { channel_id: channelId } : {}),
    pickup_customer_name: c.name,
    pickup_last_name: '',
    pickup_address: c.addressLine1,
    pickup_address_2: c.addressLine2 ?? '',
    pickup_city: c.city.slice(0, 30),
    pickup_state: c.state,
    pickup_country: c.country ?? 'India',
    pickup_pincode: Number(c.pincode),
    pickup_email: c.email || storeEmail() || '',
    pickup_phone: c.phone,
    shipping_customer_name: s.returnName ?? s.name,
    shipping_last_name: '',
    shipping_address: s.returnAddress,
    shipping_city: (s.returnCity ?? '').slice(0, 30),
    shipping_state: s.returnState ?? '',
    shipping_country: 'India',
    shipping_pincode: Number(s.returnPincode),
    shipping_phone: s.returnPhone ?? '',
    order_items: items(input),
    payment_method: 'Prepaid',
    sub_total: input.totalAmount,
    ...parcel(input),
  };

  const created = await call('POST', '/orders/create/return', body);
  const orderId = created.data?.order_id;
  const shipmentId = created.data?.shipment_id;
  if (created.status >= 400 || !orderId || !shipmentId) {
    throw failure('shiprocket_return_failed', created.status, created.data);
  }
  let assigned: { awb: string; courierName: string | null };
  try {
    assigned = await assignAwb(shipmentId, true);
  } catch (err) {
    await cancelOrder(orderId);
    throw err;
  }
  return {
    waybill: assigned.awb,
    trackingUrl: `https://shiprocket.co/tracking/${assigned.awb}`,
    carrierRef: packRef(orderId, shipmentId),
    courierName: assigned.courierName,
  };
}

/* ---- after booking -------------------------------------------------------------------- */

/** Cancel before the courier collects it. Refused once the parcel is in the network. */
export async function cancelShipment(ref: { waybill: string; carrierRef?: string | null }): Promise<void> {
  const { orderId } = unpackRef(ref.carrierRef);
  const { status, data } = orderId
    ? await call('POST', '/orders/cancel', { ids: [Number(orderId)] })
    : await call('POST', '/orders/cancel/shipment/awbs', { awbs: [ref.waybill] });
  if (status >= 400) throw failure('shiprocket_cancel_failed', status, data);
}

/** A ready-to-print PDF label. Null while Shiprocket is still generating it. */
export async function fetchLabel(ref: { waybill: string; carrierRef?: string | null }): Promise<CarrierLabel | null> {
  const { shipmentId } = unpackRef(ref.carrierRef);
  if (!shipmentId) throw new Error('shiprocket_shipment_ref_missing');
  const { status, data } = await call('POST', '/courier/generate/label', { shipment_id: [Number(shipmentId)] });
  if (status >= 400) throw failure('shiprocket_label_failed', status, data);
  if (!data?.label_url) return null;
  return { waybill: ref.waybill, url: String(data.label_url) };
}

/**
 * Shiprocket shipment status codes (tracking_data.shipment_status) in our vocabulary. Codes before
 * pickup return null: the order already reads in_transit from booking and must not move back.
 */
const STATUS_BY_CODE: Record<number, CarrierDeliveryStatus> = {
  6: 'in_transit', // Shipped
  7: 'delivered',
  8: 'failed', // Canceled
  9: 'rto', // RTO Initiated
  10: 'rto', // RTO Delivered
  12: 'failed', // Lost
  14: 'rto', // RTO Acknowledged
  17: 'out_for_delivery',
  18: 'in_transit',
  21: 'in_transit', // Undelivered (NDR): another attempt follows
  22: 'in_transit', // Delayed
  24: 'failed', // Destroyed
  25: 'failed', // Damaged
  38: 'in_transit', // Reached at destination hub
  39: 'in_transit', // Misrouted
  40: 'rto', // RTO_NDR
  41: 'rto', // RTO_OFD
  42: 'in_transit', // Picked up
  44: 'failed', // Disposed off
  45: 'failed', // Cancelled before dispatch
  46: 'rto', // RTO in transit
  51: 'in_transit', // Handed over to courier
};

/** Pure, for tests. Code first; the courier's wording is the fallback for unknown codes. */
export function mapShiprocketStatus(code: number | null | undefined, label: string): CarrierDeliveryStatus | null {
  if (code != null && STATUS_BY_CODE[code]) return STATUS_BY_CODE[code];
  const s = label.trim().toLowerCase();
  if (s.startsWith('rto')) return 'rto';
  if (s === 'delivered') return 'delivered';
  if (s.includes('out for delivery')) return 'out_for_delivery';
  if (s === 'in transit' || s === 'picked up' || s === 'shipped') return 'in_transit';
  if (s === 'lost' || s === 'canceled' || s === 'cancelled') return 'failed';
  return null;
}

export async function trackShipment(ref: { waybill: string }): Promise<CarrierTracking | null> {
  const { status, data } = await call('GET', `/courier/track/awb/${encodeURIComponent(ref.waybill)}`);
  if (status >= 400) throw failure('shiprocket_track_failed', status, data);
  const t = data?.tracking_data;
  if (!t || Number(t.track_status) === 0) return null;
  const head = t.shipment_track?.[0] ?? {};
  const code = t.shipment_status != null ? Number(t.shipment_status) : null;
  const label = String(head.current_status ?? t.shipment_track_activities?.[0]?.activity ?? 'Unknown');
  return {
    status: label,
    deliveryStatus: mapShiprocketStatus(code, label),
    statusDateTime: head.delivered_date || t.shipment_track_activities?.[0]?.date || null,
  };
}
