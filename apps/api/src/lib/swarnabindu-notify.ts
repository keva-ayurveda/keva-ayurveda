/**
 * "Enquire about dates" on the Swarnabindu page: the person gets the current dates poster on WhatsApp
 * (swarnabindu (Keva-owned; see SWARNABINDU.md) and APPOINTMENTS.md; added 27 Dec 2026). Called instead of
 * `notifyEnquiryReceived` for an enquiry tagged `swarnabindu_dates`.
 *
 * One approved template, `swarnabindu_dates` (brand/whatsapp/templates.json), with an image header (the poster as a
 * JPEG: WhatsApp rejects WebP) and the person's name. The skip rules are the enquiry notice's (WhatsApp not set up,
 * "send me updates" unticked, unusable number, STOP, test mode) and a skip sends nothing at all, no fallback. If the
 * poster send fails for any other reason (for example the template is not approved yet, Meta 132001), the person gets
 * the plain `enquiry_received` message instead. Never throws. Logs the appointment id and an error code only.
 */
import { and, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { brand } from './brand';
import { enquiryNoticeParams, enquiryNoticeSkip, notifyEnquiryReceived, type EnquiryNotice } from './enquiry-notify';
import { isPhoneOptedOut } from './notifications';
import { normalizePhone } from './phone';
import { SWARNABINDU_KEY, readSwarnabindu, type SwarnabinduData } from './swarnabindu';
import { isAllowedRecipient, sendTemplate, whatsappConfigured, WhatsAppError } from './whatsapp';
import { safeError } from './whatsapp-bot/inbound';
import type { BotLog } from './whatsapp-bot/outbox';

/** Must match the approved template exactly (name and language). */
export const SWARNABINDU_TEMPLATE = { name: 'swarnabindu_dates', language: 'en_US' } as const;

/** The storefront's built-in poster as a JPEG, used when nothing usable is saved. */
export const BUILT_IN_POSTER_JPEG = '/swarnabindu/dates-2027.jpg';

/** One send may take at most this long. */
const SEND_TIMEOUT_MS = 10_000;

/** The poster link to send: the saved JPEG copy, else a saved .jpg/.jpeg/.png, else the built-in JPEG (never a WebP). Pure. */
export function posterJpegUrl(saved: SwarnabinduData | null, siteUrl: string): string {
  const poster = saved?.poster;
  if (poster?.jpegUrl) return poster.jpegUrl;
  if (poster && /\.(jpe?g|png)(\?|#|$)/i.test(poster.url)) return poster.url;
  return `${siteUrl.replace(/\/+$/, '')}${BUILT_IN_POSTER_JPEG}`;
}

/** The template is not (yet) there or does not match: Meta 132001 and 132000. Only picks the log wording. Pure. */
export function isTemplateMissing(err: unknown): boolean {
  return err instanceof WhatsAppError && (err.code === '132001' || err.code === '132000');
}

async function readSavedPoster(): Promise<SwarnabinduData | null> {
  if (!db) return null;
  try {
    const [row] = await db
      .select({ data: schema.contentBlocks.data })
      .from(schema.contentBlocks)
      .where(and(eq(schema.contentBlocks.key, SWARNABINDU_KEY), eq(schema.contentBlocks.isActive, true)))
      .limit(1);
    return row ? readSwarnabindu(row.data) : null;
  } catch {
    return null;
  }
}

/** What the notice needs from outside, so the decisions can be tested without Meta or a database. */
export interface SwarnabinduNotifyDeps {
  configured: boolean;
  siteUrl: string;
  isOptedOut: (phone: string) => Promise<boolean>;
  isAllowed: (phone: string) => boolean;
  readPoster: () => Promise<SwarnabinduData | null>;
  send: (args: Parameters<typeof sendTemplate>[0]) => Promise<unknown>;
  /** True when the poster link answers a HEAD request with a JPEG or PNG. */
  checkImage: (url: string) => Promise<boolean>;
  fallback: (appointmentId: string, to: EnquiryNotice, log: BotLog) => Promise<void>;
}

export async function notifySwarnabinduDatesWith(
  deps: SwarnabinduNotifyDeps,
  appointmentId: string,
  to: EnquiryNotice,
  log: BotLog,
): Promise<void> {
  try {
    if (enquiryNoticeSkip(to, deps.configured)) return;
    const phone = normalizePhone(to.phone)!;
    // Never message a phone whose opt-out we could not check: a failed check throws into the catch below.
    if (await deps.isOptedOut(phone)) return;
    if (!deps.isAllowed(phone)) return;
    try {
      // A failed read counts as nothing saved.
      const saved = await deps.readPoster().catch(() => null);
      const link = posterJpegUrl(saved, deps.siteUrl);
      // The Cloud API downloads the image after accepting the send, so an unreachable poster would fail silently.
      if (!(await deps.checkImage(link))) {
        log.warn({ appointment: appointmentId, err: 'poster_unreachable' }, 'swarnabindu: poster not sent');
        await deps.fallback(appointmentId, to, log);
        return;
      }
      await deps.send({
        to: phone,
        template: SWARNABINDU_TEMPLATE.name,
        languageCode: SWARNABINDU_TEMPLATE.language,
        headerImage: { link },
        bodyParams: enquiryNoticeParams(to),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
      return;
    } catch (err) {
      const code = err instanceof WhatsAppError ? err.code : safeError(err);
      log.warn(
        { appointment: appointmentId, err: code },
        isTemplateMissing(err) ? 'swarnabindu: poster not sent (template missing)' : 'swarnabindu: poster not sent',
      );
    }
    await deps.fallback(appointmentId, to, log);
  } catch (err) {
    const code = err instanceof WhatsAppError ? err.code : safeError(err);
    log.warn({ appointment: appointmentId, err: code }, 'swarnabindu: poster enquiry not handled');
  }
}

/** HEAD the poster: true only for a 2xx answer with an image/jpeg or image/png content type. Never throws. */
export async function checkPosterImage(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
    const type = res.headers.get('content-type') ?? '';
    return res.ok && /^image\/(jpeg|png)/i.test(type);
  } catch {
    return false;
  }
}

export function notifySwarnabinduDates(appointmentId: string, to: EnquiryNotice, log: BotLog): Promise<void> {
  return notifySwarnabinduDatesWith(
    {
      configured: whatsappConfigured,
      siteUrl: brand.siteUrl,
      isOptedOut: isPhoneOptedOut,
      isAllowed: isAllowedRecipient,
      readPoster: readSavedPoster,
      send: sendTemplate,
      checkImage: checkPosterImage,
      fallback: notifyEnquiryReceived,
    },
    appointmentId,
    to,
    log,
  );
}
