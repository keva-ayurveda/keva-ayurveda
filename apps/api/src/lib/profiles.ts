import { db, schema } from '@store/db';
import { eq, sql } from 'drizzle-orm';
import type { AuthUser } from './auth';
import { normalizePhone } from './phone';

/**
 * Guarantee a profiles row for a signed-in customer.
 *
 * `orders.customer_id` is a FK to profiles, and profiles rows are normally created by the
 * `on_auth_user_created` trigger (sql/00_functions.sql). Anyone who signed up before that
 * trigger existed — or through a path that bypassed it — has no row, and writing their id
 * onto an order would fail the FK. Upserting first turns that into a no-op for the 99%
 * case and a self-heal for the rest.
 */
export async function ensureProfile(user: AuthUser): Promise<void> {
  if (!db) return;
  await db
    .insert(schema.profiles)
    .values({
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
    })
    .onConflictDoNothing();
}

/**
 * Fill in contact details the profile is still missing, using what the customer just typed at
 * checkout. A phone-OTP signup arrives with no name and no email; a Google signup with no phone.
 * Checkout is where we finally learn the rest, and a profile that stays blank shows up as a
 * nameless customer in admin and an unreachable one in support.
 *
 * COALESCE, never overwrite: anything already on the profile is the customer's own answer and
 * outranks a one-off delivery detail (they may well have shipped to a friend's name and number).
 */
export async function backfillProfileContact(
  userId: string,
  contact: { fullName?: string | null; phone?: string | null; email?: string | null },
): Promise<void> {
  if (!db) return;
  const fullName = contact.fullName?.trim() || null;
  const email = contact.email?.trim().toLowerCase() || null;
  // Store the same shape auth identities use, so "signed in as 9876543210" and "profile phone"
  // stay the same person (see ./phone).
  const phone = normalizePhone(contact.phone);
  if (!fullName && !email && !phone) return;

  await db
    .update(schema.profiles)
    .set({
      fullName: sql`coalesce(${schema.profiles.fullName}, ${fullName})`,
      email: sql`coalesce(${schema.profiles.email}, ${email})`,
      phone: sql`coalesce(${schema.profiles.phone}, ${phone})`,
    })
    .where(eq(schema.profiles.id, userId));
}
