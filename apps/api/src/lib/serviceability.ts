/**
 * PIN-code serviceability, backed by Delhivery's pin-codes API with a 24h in-memory cache
 * (Redis in prod, as with checkout idempotency — Backend §15). Serviceability data is
 * effectively static, so caching keeps checkout off the carrier's rate limit.
 *
 * Fail-open by design: when Delhivery is unconfigured or the call fails we fall back to the
 * previous MVP rule (any valid 6-digit PIN, all payment modes), so a carrier outage degrades
 * to manual fulfilment instead of blocking every checkout.
 */
import { normalizeINState, titleCasePlace } from '@store/core';
import { checkPincodeServiceability, delhiveryConfigured } from './delhivery';

export interface Serviceability {
  pincode: string;
  serviceable: boolean;
  cod: boolean;
  prepaid: boolean;
  /** Title-cased, ready to drop into the checkout form. */
  city: string | null;
  /** Canonical `IN_STATES` name — Delhivery's two-letter code is resolved here, not by the client. */
  state: string | null;
  /** 'delhivery' when the carrier answered, 'fallback' when unconfigured/unavailable. */
  source: 'delhivery' | 'fallback';
}

const TTL_MS = 24 * 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: Serviceability }>();

export function isValidPincode(pincode: string): boolean {
  return /^\d{6}$/.test(pincode);
}

/** Carrier unavailable → assume deliverable; fulfilment falls back to manual carrier entry. */
function fallback(pincode: string): Serviceability {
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
  if (!delhiveryConfigured) return fallback(pincode);

  const hit = cache.get(pincode);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;

  let value: Serviceability;
  try {
    const pc = await checkPincodeServiceability(pincode);
    value = pc
      ? {
          pincode,
          // Delhivery flags prepaid/COD independently; deliverable at all means either is on.
          serviceable: pc.prepaid || pc.cod,
          cod: pc.cod,
          prepaid: pc.prepaid,
          city: pc.city ? cleanCity(pc.city) : null,
          state: normalizeINState(pc.stateCode),
          source: 'delhivery',
        }
      : unserviceable(pincode, 'delhivery');
  } catch {
    // Carrier down or rate-limited — don't punish the customer, and don't cache the miss.
    return fallback(pincode);
  }
  cache.set(pincode, { at: Date.now(), value });
  return value;
}
