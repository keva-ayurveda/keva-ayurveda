/**
 * Shapes shared by every shipping carrier adapter (lib/delhivery.ts, lib/shiprocket.ts).
 * Routes and jobs talk to the store's carrier through lib/carrier.ts, never to an adapter directly.
 */

/** Where an order stands with the carrier, in our own vocabulary (orders.delivery_status). */
export type CarrierDeliveryStatus =
  | 'not_shipped'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'rto'
  | 'failed';

export interface PincodeServiceability {
  pin: number;
  city: string;
  district: string;
  stateCode: string;
  cod: boolean;
  prepaid: boolean;
  pickup: boolean;
}

export interface ShipmentConsignee {
  name: string;
  phone: string;
  email?: string | null;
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
  /** Where the return leg is delivered. */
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

/** One order line as a carrier invoice line (Shiprocket requires these; Delhivery ignores them). */
export interface ShipmentLine {
  name: string;
  sku: string;
  units: number;
  /** Rupees per unit, tax included. */
  sellingPrice: number;
  hsn?: string | null;
}

export interface CreateShipmentInput {
  /** Our order number, e.g. "CE-1012" — the carrier's order reference. */
  orderNumber: string;
  /** When the order was placed; defaults to now. */
  orderDate?: Date;
  paymentMode: 'COD' | 'Prepaid';
  /** Rupees, not paise. */
  codAmount: number;
  totalAmount: number;
  consignee: ShipmentConsignee;
  productsDescription: string;
  quantity: number;
  /** Per-line detail. Optional: carriers that need it fall back to one line built from the totals. */
  lines?: ShipmentLine[];
  weightGrams: number;
  dimensions?: ShipmentDimensions;
  seller?: ShipmentSeller;
  hsnCode?: string | null;
  /** Required by carriers above ₹50,000 of declared value. */
  ewaybillNumber?: string | null;
}

export interface CreateShipmentResult {
  /** The AWB / waybill the parcel travels under. */
  waybill: string;
  trackingUrl: string;
  /** The carrier's own id for the booking, when cancel/label need it (Shiprocket shipment id). */
  carrierRef?: string | null;
  /** The courier that will carry it, when the carrier is an aggregator (e.g. "Delhivery Surface"). */
  courierName?: string | null;
  /** Something staff must still do by hand (e.g. request the pickup); the booking itself succeeded. */
  notice?: string | null;
}

export interface CarrierLabel {
  waybill: string;
  /** A ready-to-print PDF, when the carrier renders one. */
  url?: string | null;
  /** Raw slip data, when the carrier returns data instead of a PDF (Delhivery packing slip). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data?: any;
}

export interface CarrierTracking {
  /** The carrier's own wording, shown to staff ("In Transit", "RTO Initiated"…). */
  status: string;
  /** That status in our vocabulary, or null when it should not move the order. */
  deliveryStatus: CarrierDeliveryStatus | null;
  statusDateTime: string | null;
}
