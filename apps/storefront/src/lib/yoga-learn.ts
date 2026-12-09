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

/** Plain sentence for a failed enrol or verify call. Never shows a raw code or exception. */
export function enrolErrorText(err: unknown): string {
  const e = yogaLearn.errors;
  const code = (err as { body?: { error?: unknown } } | null)?.body?.error;
  switch (code) {
    case "not_enrollable": return e.not_enrollable;
    case "prepaid_unavailable": return e.prepaid_unavailable;
    case "amount_mismatch": case "currency_mismatch": case "payment_mismatch": case "payment_order_mismatch": case "order_mismatch":
      return e.amount_mismatch;
    case "payment_not_captured": return e.payment_not_captured;
    case "invalid_signature": return e.invalid_signature;
    case "payment_gateway_error": return e.gateway;
    default: return e.generic;
  }
}

export const apiStatus = (err: unknown): number | undefined => (err as { status?: number } | null)?.status;
export const apiCode = (err: unknown): string | undefined => {
  const c = (err as { body?: { error?: unknown } } | null)?.body?.error;
  return typeof c === "string" ? c : undefined;
};

/** Vimeo ids in the catalogue are digits only. Anything else is not embedded. */
export function vimeoEmbedUrl(video: { provider: string; ref: string } | null): string | null {
  if (!video || video.provider !== "vimeo" || !/^\d{1,12}$/.test(video.ref)) return null;
  return `https://player.vimeo.com/video/${video.ref}?dnt=1`;
}
