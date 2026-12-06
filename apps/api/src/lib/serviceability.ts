/**
 * PIN-code serviceability, backed by the store's carrier (lib/carrier.ts) with a 24h in-memory cache
 * (Redis in prod, as with checkout idempotency — Backend §15). Serviceability data is
 * effectively static, so caching keeps checkout off the carrier's rate limit.
 *
 * Fail-open by design: when no carrier is configured or the call fails we fall back to the
 * previous MVP rule (any valid 6-digit PIN), so a carrier outage degrades to manual fulfilment
 * instead of blocking every checkout. One exception: cash on delivery. COD is only offered where
 * the delivery partner says it collects cash (COM-10), so while a configured carrier cannot be
 * asked, the fallback is prepaid-only. With no carrier configured at all there is no partner list
 * to honour, and COD is governed by the store's own setting and value cap alone.
 */
import { normalizeINState, titleCasePlace } from '@store/core';
import { activeCarrier } from './carrier';
import type { PincodeServiceability } from './carrier-types';

export interface Serviceability {
  pincode: string;
  serviceable: boolean;
  cod: boolean;
  prepaid: boolean;
  /** Title-cased, ready to drop into the checkout form. */
  city: string | null;
  /** Canonical `IN_STATES` name — a carrier's state code or spelling is resolved here, not by the client. */
  state: string | null;
  /** Which carrier answered, or 'fallback' when none is configured or it was unreachable. */
  source: 'delhivery' | 'shiprocket' | 'fallback';
}

const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: Serviceability }>();

export function isValidPincode(pincode: string): boolean {
  return /^\d{6}$/.test(pincode);
}

/** No carrier configured → assume deliverable; fulfilment uses manual carrier entry. */
export function fallback(pincode: string): Serviceability {
  return {
    pincode,
    serviceable: true,
    cod: true,
    prepaid: true,
    city: null,
    state: null,
    source: 'fallback',
  };
}

/**
 * Carrier configured but unreachable (down, timed out, rate-limited). Prepaid stays open — the
 * shipment can be booked once the carrier is back — but COD waits for the carrier's own yes for
 * this PIN instead of being taken on trust. Not cached, so COD returns with the carrier.
 */
export function carrierUnavailable(pincode: string): Serviceability {
  return { ...fallback(pincode), cod: false };
}

function unserviceable(pincode: string, source: Serviceability['source']): Serviceability {
  return { pincode, serviceable: false, cod: false, prepaid: false, city: null, state: null, source };
}

/**
 * Delhivery disambiguates same-named cities with a trailing region tag — "SILVASSA-DNH",
 * "BILASPUR-CG". That belongs in the state field, not the city one, so drop it.
 */
function cleanCity(city: string): string {
  const suffix = city.match(/-([A-Za-z]{2,3})$/);
  const bare = suffix && normalizeINState(suffix[1]) ? city.slice(0, suffix.index) : city;
  return titleCasePlace(bare.trim());
}

export async function resolveServiceability(pincode: string): Promise<Serviceability> {
  if (!isValidPincode(pincode)) return unserviceable(pincode, 'fallback');
  if (!activeCarrier) return fallback(pincode);

  const hit = cache.get(pincode);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  let value: Serviceability;
  try {
    value = fromCarrier(pincode, await activeCarrier.checkPincode(pincode), activeCarrier.id);
  } catch {
    // Carrier down or rate-limited — don't punish a prepaid customer, and don't cache the miss.
    return carrierUnavailable(pincode);
  }
  cache.set(pincode, { at: Date.now(), value });
  return value;
}

/** The carrier's answer for a PIN; null means it does not serve the PIN at all. */
export function fromCarrier(
  pincode: string,
  pc: PincodeServiceability | null,
  source: 'delhivery' | 'shiprocket' = 'delhivery',
): Serviceability {
  if (!pc) return unserviceable(pincode, source);
  return {
    pincode,
    // Carriers flag prepaid/COD independently; deliverable at all means either is on.
    serviceable: pc.prepaid || pc.cod,
    cod: pc.cod,
    prepaid: pc.prepaid,
    city: pc.city ? cleanCity(pc.city) : null,
    state: normalizeINState(pc.stateCode),
    source,
  };
}
