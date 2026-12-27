/**
 * City and state from a PIN code lookup, for the checkout address.
 *
 * `placePin` is the PIN code the current city and state belong to ("" when no lookup has filled or confirmed
 * them yet). It is kept in the saved draft, so the rule still holds after a reload:
 * - a different PIN from `placePin` means a different place, so its city and state replace the old ones;
 * - otherwise only empty boxes are filled, so a city the shopper typed or corrected is never undone.
 */
export interface PlaceFields {
  city: string;
  state: string;
  placePin: string;
}

export function placeFromPin<T extends PlaceFields>(
  current: T,
  found: { pincode: string; city: string | null; state: string | null },
): T {
  // Nothing known about this PIN (carrier down, or not served): leave the boxes to the shopper.
  if (!found.city && !found.state) return current;
  const moved = current.placePin !== "" && current.placePin !== found.pincode;
  const pick = (now: string, next: string | null) => (moved ? (next ?? "") : now.trim() ? now : (next ?? now));
  return {
    ...current,
    city: pick(current.city, found.city),
    state: pick(current.state, found.state),
    placePin: found.pincode,
  };
}
