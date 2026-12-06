/**
 * The store's shipping carrier. Routes, the tracking poller and checkout's PIN check talk to this
 * module only, so a store can run on Delhivery directly or on Shiprocket (an aggregator that books
 * Delhivery, Blue Dart, Xpressbees… behind one API) without any code path knowing which.
 *
 * Which one: SHIPPING_PROVIDER=delhivery|shiprocket|none. Unset picks whichever is configured,
 * Shiprocket first. Neither configured means manual fulfilment: staff type the carrier and tracking
 * number, and every valid PIN is treated as deliverable (lib/serviceability.ts).
 *
 * Shipments already booked keep the carrier they were booked with (fulfillments.carrier), so a
 * store that switches carrier can still track, cancel and print labels for its older parcels as
 * long as the old carrier's credentials stay set.
 */
import type {
  CarrierLabel,
  CarrierTracking,
  CreateShipmentInput,
  CreateShipmentResult,
  PincodeServiceability,
} from './carrier-types';
import * as delhivery from './delhivery';
import * as shiprocket from './shiprocket';

export type CarrierId = 'delhivery' | 'shiprocket';

/** A booked parcel as the carrier knows it. */
export interface ShipmentRef {
  waybill: string;
  /** The carrier's own booking id (Shiprocket shipment id); null for Delhivery. */
  carrierRef?: string | null;
}

export interface Carrier {
  id: CarrierId;
  /** Stored in fulfillments.carrier / return_requests.carrier and shown to staff and customers. */
  name: string;
  configured: boolean;
  /** The pickup address name registered with the carrier; booking needs it. */
  pickupLocation: string | null;
  checkPincode(pincode: string): Promise<PincodeServiceability | null>;
  createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult>;
  createReversePickup(input: CreateShipmentInput): Promise<CreateShipmentResult>;
  cancelShipment(ref: ShipmentRef): Promise<void>;
  label(ref: ShipmentRef): Promise<CarrierLabel | null>;
  track(ref: ShipmentRef): Promise<CarrierTracking | null>;
}

const delhiveryCarrier: Carrier = {
  id: 'delhivery',
  name: 'Delhivery',
  configured: delhivery.delhiveryConfigured,
  pickupLocation: delhivery.delhiveryPickupLocation ?? null,
  checkPincode: delhivery.checkPincodeServiceability,
  createShipment: delhivery.createShipment,
  createReversePickup: delhivery.createReversePickup,
  cancelShipment: (ref) => delhivery.cancelShipment(ref.waybill),
  label: (ref) => delhivery.fetchPackingSlip(ref.waybill),
  async track(ref) {
    const t = await delhivery.trackShipment(ref.waybill);
    if (!t) return null;
    return {
      status: t.status,
      deliveryStatus: delhivery.mapDelhiveryStatus(t.status, t.statusType),
      statusDateTime: t.statusDateTime,
    };
  },
};

const shiprocketCarrier: Carrier = {
  id: 'shiprocket',
  name: 'Shiprocket',
  configured: shiprocket.shiprocketConfigured,
  pickupLocation: shiprocket.shiprocketPickupLocation,
  checkPincode: shiprocket.checkPincodeServiceability,
  createShipment: shiprocket.createShipment,
  createReversePickup: shiprocket.createReversePickup,
  cancelShipment: shiprocket.cancelShipment,
  label: shiprocket.fetchLabel,
  track: shiprocket.trackShipment,
};

const CARRIERS: Record<CarrierId, Carrier> = {
  delhivery: delhiveryCarrier,
  shiprocket: shiprocketCarrier,
};

/** Pure, for tests: which carrier a store uses given its setting and what is configured. */
export function chooseCarrier(
  setting: string | undefined,
  configured: Record<CarrierId, boolean>,
): CarrierId | null {
  const wanted = (setting ?? '').trim().toLowerCase();
  if (wanted === 'none' || wanted === 'manual') return null;
  if (wanted === 'delhivery' || wanted === 'shiprocket') return configured[wanted] ? wanted : null;
  if (configured.shiprocket) return 'shiprocket';
  if (configured.delhivery) return 'delhivery';
  return null;
}

const activeId = chooseCarrier(process.env.SHIPPING_PROVIDER, {
  delhivery: delhiveryCarrier.configured,
  shiprocket: shiprocketCarrier.configured,
});

/** The carrier new shipments are booked with, or null for manual fulfilment. */
export const activeCarrier: Carrier | null = activeId ? CARRIERS[activeId] : null;

/** Booking needs both credentials and a registered pickup location. */
export const carrierCanBook = !!activeCarrier?.pickupLocation;

/** The adapter for a parcel already booked, by the name stored on it; null if it has no API behind it. */
export function carrierByName(name: string | null | undefined): Carrier | null {
  if (!name) return null;
  const match = Object.values(CARRIERS).find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  return match?.configured ? match : null;
}

/** Names of every configured carrier, for queries over in-flight parcels. */
export const trackableCarrierNames: string[] = Object.values(CARRIERS)
  .filter((c) => c.configured)
  .map((c) => c.name);
