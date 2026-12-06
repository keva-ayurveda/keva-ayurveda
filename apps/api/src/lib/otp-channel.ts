/**
 * Which channel a phone sign-in code goes out on: WhatsApp first, SMS as the fallback.
 *
 * Supabase generates the code and calls our Send SMS hook (routes/auth-hooks.ts); it does not
 * pass on `channel: 'whatsapp'` from the client, so the engine decides here. WhatsApp can't tell
 * us synchronously that a number isn't on WhatsApp: that arrives later as a `failed` status
 * webhook (error 131026). So the decision for the *next* code learns from that webhook, and the
 * hook itself never waits on delivery.
 *
 * `otp_channel` never stores the code, only the last WhatsApp message id and a preference.
 */
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';

export type OtpChannel = 'whatsapp' | 'sms';

/** An SMS preference lapses after this, so a number that has since joined WhatsApp is retried. */
export const SMS_PREFERENCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Meta error for "this number is not on WhatsApp" (or runs an app too old for the template). */
export const NOT_ON_WHATSAPP = '131026';

export interface ChannelInput {
  /** The `whatsapp_login` feature flag. */
  flagOn: boolean;
  /** WhatsApp credentials present. */
  waConfigured: boolean;
  /** The number passes WHATSAPP_TEST_RECIPIENTS (always true when no allowlist is set). */
  waAllowed: boolean;
  /** MSG91 configured, and the number passes MSG91_TEST_RECIPIENTS. */
  smsAvailable: boolean;
  /** Supabase's `sms.sms_type`: 'otp' | 'phone_change' | 'signup_confirm' | 'mfa'... */
  smsType?: string | null;
  preferred?: string | null;
  preferredAt?: Date | null;
  now: Date;
}

export interface ChannelPlan {
  /** Channel to try first; null when no channel can deliver to this number. */
  primary: OtpChannel | null;
  /** Channel to try if the first one throws. */
  fallback: OtpChannel | null;
}

/** Pure, so every branch is unit-tested (otp-channel.test.ts). */
export function chooseOtpChannel(i: ChannelInput): ChannelPlan {
  // MFA codes stay on SMS: an authentication template on a second factor adds nothing but cost.
  const waPossible = i.flagOn && i.waConfigured && i.waAllowed && i.smsType !== 'mfa';
  const prefersSms =
    i.preferred === 'sms' &&
    !!i.preferredAt &&
    i.now.getTime() - i.preferredAt.getTime() < SMS_PREFERENCE_TTL_MS;

  if (waPossible && i.smsAvailable) {
    return prefersSms ? { primary: 'sms', fallback: 'whatsapp' } : { primary: 'whatsapp', fallback: 'sms' };
  }
  // With only one channel there is nothing to prefer: a stale "sms" preference must not lock the
  // customer out when SMS isn't set up.
  if (waPossible) return { primary: 'whatsapp', fallback: null };
  if (i.smsAvailable) return { primary: 'sms', fallback: null };
  return { primary: null, fallback: null };
}

export async function getOtpPreference(
  phone: string,
): Promise<{ preferred: string | null; preferredAt: Date | null } | null> {
  if (!db) return null;
  const [row] = await db
    .select({ preferred: schema.otpChannel.preferred, preferredAt: schema.otpChannel.preferredAt })
    .from(schema.otpChannel)
    .where(eq(schema.otpChannel.phone, phone))
    .limit(1);
  return row ?? null;
}

/** Remember the WhatsApp message id, so a later `failed` status can be traced back to this phone. */
export async function recordWhatsappCodeSent(phone: string, messageId: string): Promise<void> {
  if (!db) return;
  const now = new Date();
  await db
    .insert(schema.otpChannel)
    .values({ phone, lastMessageId: messageId, updatedAt: now })
    .onConflictDoUpdate({ target: schema.otpChannel.phone, set: { lastMessageId: messageId, updatedAt: now } });
}

/** Send this phone's codes by SMS from now on (for SMS_PREFERENCE_TTL_MS). */
export async function preferSms(phone: string, reason: 'not_on_whatsapp' | 'user_choice'): Promise<void> {
  if (!db) return;
  const now = new Date();
  await db
    .insert(schema.otpChannel)
    .values({ phone, preferred: 'sms', reason, preferredAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: schema.otpChannel.phone,
      set: { preferred: 'sms', reason, preferredAt: now, updatedAt: now },
    });
}

/**
 * Called for every WhatsApp status webhook. A sign-in code that failed because the number isn't on
 * WhatsApp switches that phone to SMS. Returns true when it was a sign-in code.
 */
export async function applyOtpDeliveryStatus(
  messageId: string,
  status: string,
  errorCode?: string,
): Promise<boolean> {
  if (!db || !messageId) return false;
  if (status !== 'failed' || errorCode !== NOT_ON_WHATSAPP) return false;
  const [row] = await db
    .select({ phone: schema.otpChannel.phone })
    .from(schema.otpChannel)
    .where(eq(schema.otpChannel.lastMessageId, messageId))
    .limit(1);
  if (!row) return false;
  await preferSms(row.phone, 'not_on_whatsapp');
  return true;
}
