import { fetchAuthProviders } from "@/lib/auth";
import { storeApi } from "@/lib/store";
import type { SignInOptions } from "@/lib/sign-in-options";

/*
 * The sign-in options as the browser reads them, for forms that didn't get them from the server (the sign-in
 * dialog). Read once and kept for the page session, so reopening the dialog shows the form at once instead of
 * a skeleton while three requests run again. After FRESH_MS the next read refreshes them in the background
 * while the kept copy is shown.
 */
const FRESH_MS = 5 * 60_000;

let kept: SignInOptions | null = null;
let keptAt = 0;
let pending: Promise<SignInOptions> | null = null;

/** The options read so far this session, or `null` before the first read finishes. */
export function keptSignInOptions(): SignInOptions | null {
  return kept;
}

/** Reads the options (deduplicated while a read is running). Never rejects: unknown channels count as off. */
export function loadSignInOptions(): Promise<SignInOptions> {
  if (kept && Date.now() - keptAt < FRESH_MS) return Promise.resolve(kept);
  pending ??= Promise.all([
    fetchAuthProviders(),
    storeApi.auth.channels().catch(() => ({ whatsapp: false, sms: false })),
    // Flags are opt-in: if they can't be read, email stays hidden.
    storeApi.features().catch((): Partial<Record<string, boolean>> => ({})),
  ])
    .then(([providers, channels, features]) => {
      kept = { providers, channels, emailLogin: features.email_login === true };
      keptAt = Date.now();
      return kept;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}
