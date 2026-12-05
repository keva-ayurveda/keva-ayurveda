/**
 * Address-book writes. Account → Saved addresses tells the customer "addresses you use at
 * checkout will appear here", so checkout is what has to put them there — nothing else in the
 * storefront ever POSTs an address.
 */
import { db, schema } from '@store/db';
import { and, eq, ne } from 'drizzle-orm';
import type { AddressInput } from './orders';

type AddressLike = {
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
  country?: string | null;
};

/**
 * Identity of a place, not of a string: "Flat 3B , Indiranagar" and "flat 3b, Indiranagar" are
 * the same doorstep and must not become two entries in the book after two orders.
 */
function placeKey(a: AddressLike): string {
  return [a.line1, a.line2 ?? '', a.city, a.state, a.pincode, a.country ?? 'IN']
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, ' '))
    .join('|');
}

/**
 * Save the address an order was just placed with onto the customer's profile, and make it the
 * default so the next checkout can offer it first.
 *
 * Re-ordering to somewhere they've shipped before refreshes that entry rather than duplicating
 * it — the name and phone on the new order are the current ones. Best-effort by design: the
 * caller must never fail a paid order because the address book didn't update.
 */
export async function rememberCheckoutAddress(
  customerId: string,
  address: AddressInput,
): Promise<void> {
  if (!db) return;

  const existing = await db
    .select()
    .from(schema.addresses)
    .where(
      and(eq(schema.addresses.customerId, customerId), eq(schema.addresses.type, 'shipping')),
    );
  const key = placeKey(address);
  const match = existing.find((row) => placeKey(row) === key);

  await db.transaction(async (tx) => {
    let addressId: string;
    if (match) {
      await tx
        .update(schema.addresses)
        .set({ name: address.name, phone: address.phone, isDefault: true })
        .where(eq(schema.addresses.id, match.id));
      addressId = match.id;
    } else {
      const [row] = await tx
        .insert(schema.addresses)
        .values({
          customerId,
          type: 'shipping',
          name: address.name,
          phone: address.phone,
          line1: address.line1,
          line2: address.line2 ?? null,
          city: address.city,
          state: address.state,
          pincode: address.pincode,
          country: address.country || 'IN',
          isDefault: true,
        })
        .returning({ id: schema.addresses.id });
      if (!row) return;
      addressId = row.id;
    }

    // Exactly one default per customer — cleared inside the same transaction so a concurrent
    // read never sees two (or, worse, none).
    await tx
      .update(schema.addresses)
      .set({ isDefault: false })
      .where(
        and(eq(schema.addresses.customerId, customerId), ne(schema.addresses.id, addressId)),
      );
  });
}
