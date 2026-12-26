/**
 * "We received your enquiry" on WhatsApp, for an enquiry sent from the website (appointments, Keva-owned module,
 * see APPOINTMENTS.md; added 26 Dec 2026). The enquiry form has no email field, so this is the only message the
 * person gets; staff get their own email (lib/staff-alert.ts).
 *
 * One approved template, `enquiry_received` (brand/whatsapp/templates.json), with the person's name. Not sent when
 * WhatsApp is not set up, the "send me updates" box was unticked, the number is unusable or opted out (STOP), or
 * test mode does not allow the number. Called once, right after the enquiry is saved, and not awaited. Never throws.
 * Logs the appointment id and an error code only: no phone, no name, no message text.
 */
import { clean, isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import { isAllowedRecipient, sendTemplate, whatsappConfigured, WhatsAppError } from './whatsapp';
import { safeError } from './whatsapp-bot/inbound';
import type { BotLog } from './whatsapp-bot/outbox';

/** Must match the approved template exactly (name and language). */
export const ENQUIRY_TEMPLATE = { name: 'enquiry_received', language: 'en_US' } as const;

/** One send may take at most this long. */
const SEND_TIMEOUT_MS = 10_000;

export interface EnquiryNotice {
  name: string;
  phone: string;
  /** The form's "send me updates on WhatsApp" box; only an explicit false stops the message. */
  whatsappUpdates?: boolean;
}

/** The template's one variable: the name as typed, flattened and shortened as every template value is. */
export function enquiryNoticeParams(to: Pick<EnquiryNotice, 'name'>): string[] {
  return [clean(to.name) || 'there'];
}

/** Why no message goes out before anything is looked up, or null when it may. Pure. */
export function enquiryNoticeSkip(to: EnquiryNotice, configured: boolean): 'not_configured' | 'no_updates' | 'no_phone' | null {
  if (!configured) return 'not_configured';
  if (to.whatsappUpdates === false) return 'no_updates';
  if (!normalizePhone(to.phone)) return 'no_phone';
  return null;
}

export async function notifyEnquiryReceived(appointmentId: string, to: EnquiryNotice, log: BotLog): Promise<void> {
  try {
    if (enquiryNoticeSkip(to, whatsappConfigured)) return;
    const phone = normalizePhone(to.phone)!;
    // Never message a phone whose opt-out we could not check: a failed check throws into the catch below.
    if (await isPhoneOptedOut(phone)) return;
    if (!isAllowedRecipient(phone)) return;
    await sendTemplate({
      to: phone,
      template: ENQUIRY_TEMPLATE.name,
      languageCode: ENQUIRY_TEMPLATE.language,
      bodyParams: enquiryNoticeParams(to),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (err) {
    const code = err instanceof WhatsAppError ? err.code : safeError(err);
    log.warn({ appointment: appointmentId, err: code }, 'enquiry: WhatsApp template not sent');
  }
}
