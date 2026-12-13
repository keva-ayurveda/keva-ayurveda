import type { YogaLearnerDay } from "@store/storefront-kit";
import { yogaLearn } from "@/content/yoga";

/* Helpers for the signed-in yoga views. Pure, no server-only imports. */

const TZ = "Asia/Kolkata";
const dateFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFmt = new Intl.DateTimeFormat("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true });
const dateTimeFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: TZ, day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true,
});

/** "9 December 2026", in India time. */
export function formatIstDate(iso: string): string {
  return dateFmt.format(new Date(iso));
}

/** "6:00 am IST" today, "10 December, 6:00 am IST" on another day. India time. */
export function formatOpensAt(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const sameDay = dayFmt.format(d) === dayFmt.format(now);
  return `${(sameDay ? timeFmt : dateTimeFmt).format(d)} IST`;
}

/** The sentence under a day in the list, in words (state is never colour alone). */
export function dayStateText(day: Pick<YogaLearnerDay, "state" | "opensAt">): string {
  const p = yogaLearn.progress;
  switch (day.state) {
    case "done": return p.done;
    case "open": return p.open;
    case "waiting": return day.opensAt ? p.opensAt(formatOpensAt(day.opensAt)) : p.locked;
    case "locked": return p.locked;
    default: return p.comingSoon;
  }
}

/** Plain sentence for a failed enrol call (before any payment, so "not charged" is true). */
export function enrolErrorText(err: unknown): string {
  const e = yogaLearn.errors;
  switch (apiCode(err)) {
    case "not_enrollable": return e.not_enrollable;
    case "prepaid_unavailable": return e.prepaid_unavailable;
    case "payment_gateway_error": return e.gateway;
    default: return e.generic;
  }
}

/** Verify answers after which the payment itself is wrong or unmatched; polling cannot fix them. */
const FINAL_VERIFY_CODES = new Set([
  "invalid_signature", "amount_mismatch", "currency_mismatch", "payment_mismatch",
  "payment_order_mismatch", "order_mismatch", "payment_not_captured",
]);
export const isFinalVerifyFailure = (err: unknown): boolean => {
  const code = apiCode(err);
  return apiStatus(err) === 400 && code !== undefined && FINAL_VERIFY_CODES.has(code);
};

export const apiStatus = (err: unknown): number | undefined => (err as { status?: number } | null)?.status;
export const apiCode = (err: unknown): string | undefined => {
  const c = (err as { body?: { error?: unknown } } | null)?.body?.error;
  return typeof c === "string" ? c : undefined;
};

/**
 * Only a digits-only Vimeo ref is embedded. UNCONFIRMED: the catalogue's refs are 7 to 8 digits, which is the range
 * of Vimeo showcase ids, not current video ids (9 to 10 digits). `player.vimeo.com/video/<id>` plays video ids only,
 * so confirm the ref type with one real embed before the `videosEnabled` setting is turned on.
 */
export function vimeoEmbedUrl(video: { provider: string; ref: string } | null): string | null {
  if (!video || video.provider !== "vimeo" || !/^\d{1,12}$/.test(video.ref)) return null;
  return `https://player.vimeo.com/video/${video.ref}?dnt=1`;
}
