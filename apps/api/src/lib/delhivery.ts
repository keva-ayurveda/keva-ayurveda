/**
 * Delhivery shipping adapter — REST API over their token-based auth, no SDK dependency.
 * Degrades gracefully: when DELHIVERY_API_TOKEN is absent, delhiveryConfigured is false
 * and fulfilment falls back to manual carrier entry (Backend §3.7).
 */
const token = process.env.DELHIVERY_API_TOKEN;
const baseUrl = (process.env.DELHIVERY_BASE_URL ?? 'https://track.delhivery.com').replace(/\/$/, '');
const pickupLocation = process.env.DELHIVERY_PICKUP_LOCATION;

export const delhiveryConfigured = !!token;

function authHeader(): string {
  return `Token ${token}`;
}

export interface PincodeServiceability {
  pin: number;
  city: string;
  district: string;
  stateCode: string;
  cod: boolean;
  prepaid: boolean;
  pickup: boolean;
}

/** Read-only check — is a pincode serviceable, and for which payment modes. */
export async function checkPincodeServiceability(pincode: string): Promise<PincodeServiceability | null> {
  if (!delhiveryConfigured) throw new Error('delhivery_not_configured');
  const res = await fetch(
    `${baseUrl}/c/api/pin-codes/json/?token=${token}&filter_codes=${encodeURIComponent(pincode)}`,
    { headers: { authorization: authHeader() } },
  );
  if (!res.ok) throw new Error(`delhivery_pincode_check_failed: ${res.status} ${await res.text()}`);
  const data = (await res.json()) as {
    delivery_codes?: { postal_code: Record<string, unknown> }[];
  };
  const pc = data.delivery_codes?.[0]?.postal_code;
  if (!pc) return null;
  return {
    pin: pc.pin as number,
    city: pc.city as string,
    district: pc.district as string,
    stateCode: pc.state_code as string,
    cod: pc.cod === 'Y',
    prepaid: pc.pre_paid === 'Y',
    pickup: pc.pickup === 'Y',
  };
}

export { pickupLocation as delhiveryPickupLocation };

export interface ShipmentConsignee {
  name: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  pincode: string;
  country?: string;
}

/** Seller of record on the label/manifest — GSTIN is mandatory once e-waybill rules bite. */
export interface ShipmentSeller {
  name: string;
  gstin?: string;
  address?: string;
  /** Where the return leg is delivered; Delhivery calls these the `return_*` fields. */
  returnAddress?: string;
  returnCity?: string;
  returnState?: string;
  returnPincode?: string;
  returnPhone?: string;
  returnName?: string;
}

/** Packed carton in cm — carriers bill volumetric weight, so omitting these overcharges us. */
export interface ShipmentDimensions {
  lengthCm: number;
  breadthCm: number;
  heightCm: number;
}

export interface CreateShipmentInput {
  /** Our order number, e.g. "CE-1012" — sent as Delhivery's `order` reference. */
  orderNumber: string;
  paymentMode: 'COD' | 'Prepaid';
  /** Rupees, not paise. */
  codAmount: number;
  totalAmount: number;
  consignee: ShipmentConsignee;
  productsDescription: string;
  quantity: number;
  weightGrams: number;
  dimensions?: ShipmentDimensions;
  seller?: ShipmentSeller;
  hsnCode?: string | null;
  /** Delhivery requires an e-waybill number above ₹50,000 of declared value. */
  ewaybillNumber?: string | null;
}

export interface CreateShipmentResult {
  waybill: string;
  trackingUrl: string;
}

/**
 * Creates a shipment via Delhivery's Order Creation ("CMU") API — POST /api/cmu/create.json,
 * form-urlencoded body `format=json&data=<json>` (docs: delhivery-express-api-doc.readme.io).
 * pickup_location.name must match a warehouse already registered in the Delhivery dashboard
 * exactly (case-sensitive) — mismatches fail the whole call.
 */
export async function createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult> {
  return postShipment(buildShipment(input));
}

/** Shared CMU payload for both the forward leg and the reverse (pickup) leg. */
function buildShipment(input: CreateShipmentInput, reverse = false): Record<string, string> {
  const seller = input.seller;
  const dims = input.dimensions;
  const shipment: Record<string, string> = {
    name: input.consignee.name,
    add: [input.consignee.addressLine1, input.consignee.addressLine2].filter(Boolean).join(', '),
    pin: input.consignee.pincode,
    city: input.consignee.city,
    state: input.consignee.state,
    country: input.consignee.country ?? 'India',
    phone: input.consignee.phone,
    order: input.orderNumber,
    payment_mode: reverse ? 'Pickup' : input.paymentMode,
    products_desc: input.productsDescription,
    cod_amount: !reverse && input.paymentMode === 'COD' ? String(input.codAmount) : '0',
    total_amount: String(input.totalAmount),
    quantity: String(input.quantity),
    weight: String(input.weightGrams),
    shipping_mode: 'Surface',
  };

  if (dims) {
    shipment.shipment_length = String(dims.lengthCm);
    shipment.shipment_width = String(dims.breadthCm);
    shipment.shipment_height = String(dims.heightCm);
  }
  if (input.hsnCode) shipment.hsn_code = input.hsnCode;
  if (input.ewaybillNumber) shipment.ewbn = input.ewaybillNumber;

  if (seller) {
    shipment.seller_name = seller.name;
    if (seller.gstin) shipment.seller_gst_tin = seller.gstin;
    if (seller.address) shipment.seller_add = seller.address;
    shipment.seller_inv = input.orderNumber;
    // On a reverse pickup these decide where the courier delivers the parcel back to.
    if (seller.returnAddress) shipment.return_add = seller.returnAddress;
    if (seller.returnCity) shipment.return_city = seller.returnCity;
    if (seller.returnState) shipment.return_state = seller.returnState;
    if (seller.returnPincode) shipment.return_pin = seller.returnPincode;
    if (seller.returnPhone) shipment.return_phone = seller.returnPhone;
    shipment.return_name = seller.returnName ?? seller.name;
  }
  return shipment;
}

async function postShipment(shipment: Record<string, string>): Promise<CreateShipmentResult> {
  if (!delhiveryConfigured) throw new Error('delhivery_not_configured');
  if (!pickupLocation) throw new Error('delhivery_pickup_location_not_configured');

  const payload = {
    shipments: [shipment],
    pickup_location: { name: pickupLocation },
  };

  const res = await fetch(`${baseUrl}/api/cmu/create.json`, {
    method: 'POST',
    headers: {
      authorization: authHeader(),
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: `format=json&data=${encodeURIComponent(JSON.stringify(payload))}`,
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`delhivery_create_shipment_bad_response: ${res.status} ${text.slice(0, 500)}`);
  }
  const pkg = data?.packages?.[0];
  if (!res.ok || data?.success === false || !pkg?.waybill || pkg?.status !== 'Success') {
    throw new Error(`delhivery_create_shipment_failed: ${res.status} ${JSON.stringify(data).slice(0, 800)}`);
  }
  return {
    waybill: pkg.waybill as string,
    trackingUrl: `https://www.delhivery.com/track-v2/package/${pkg.waybill}`,
  };
}

/**
 * Reverse pickup for a return: `payment_mode: "Pickup"` flips the leg, so the consignee block is
 * the *customer we collect from* and the `return_*` block is our warehouse (the destination).
 */
export async function createReversePickup(input: CreateShipmentInput): Promise<CreateShipmentResult> {
  if (!input.seller?.returnPincode && !input.seller?.returnAddress) {
    throw new Error('delhivery_return_address_not_configured');
  }
  return postShipment(buildShipment(input, true));
}

/**
 * Cancel a booked waybill before it is picked up — POST /api/p/edit with cancellation:"true".
 * Delhivery refuses once the parcel is in the network, which surfaces as a non-success body.
 */
export async function cancelShipment(waybill: string): Promise<void> {
  if (!delhiveryConfigured) throw new Error('delhivery_not_configured');
  const res = await fetch(`${baseUrl}/api/p/edit`, {
    method: 'POST',
    headers: { authorization: authHeader(), 'content-type': 'application/json' },
    body: JSON.stringify({ waybill, cancellation: 'true' }),
  });
  const text = await res.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`delhivery_cancel_bad_response: ${res.status} ${text.slice(0, 400)}`);
  }
  // Their success flag is `status: true`; failures carry a human-readable `remark`/`error`.
  if (!res.ok || data?.status === false || data?.status === 'false') {
    const reason = data?.remark ?? data?.error ?? JSON.stringify(data).slice(0, 300);
    throw new Error(`delhivery_cancel_failed: ${reason}`);
  }
}

export interface PackingSlip {
  waybill: string;
  /** Delhivery's rendered slip payload — barcode, addresses, order lines. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
}

/** GET /api/p/packing_slip?wbns=<awb> — label/manifest data for printing. */
export async function fetchPackingSlip(waybill: string): Promise<PackingSlip | null> {
  if (!delhiveryConfigured) throw new Error('delhivery_not_configured');
  const res = await fetch(
    `${baseUrl}/api/p/packing_slip?wbns=${encodeURIComponent(waybill)}&pdf=false`,
    { headers: { authorization: authHeader() } },
  );
  if (!res.ok) throw new Error(`delhivery_packing_slip_failed: ${res.status} ${await res.text()}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await res.json()) as any;
  const slip = data?.packages?.[0];
  if (!slip) return null;
  return { waybill, data: slip };
}

export interface TrackingStatus {
  status: string;
  statusType: string;
  statusDateTime: string | null;
}

/** GET /api/v1/packages/json/?waybill=<awb> — current status of a shipment already created. */
export async function trackShipment(waybill: string): Promise<TrackingStatus | null> {
  if (!delhiveryConfigured) throw new Error('delhivery_not_configured');
  const res = await fetch(
    `${baseUrl}/api/v1/packages/json/?waybill=${encodeURIComponent(waybill)}&token=${token}`,
    { headers: { authorization: authHeader() } },
  );
  if (!res.ok) throw new Error(`delhivery_track_failed: ${res.status} ${await res.text()}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await res.json()) as any;
  const shipment = data?.ShipmentData?.[0]?.Shipment;
  if (!shipment) return null;
  const status = shipment.Status ?? {};
  return {
    status: status.Status ?? 'Unknown',
    statusType: status.StatusType ?? '',
    statusDateTime: status.StatusDateTime ?? null,
  };
}
