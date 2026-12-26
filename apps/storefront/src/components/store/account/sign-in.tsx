"use client";

import { createContext, use, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { browser } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CircleAlert, Loader2, Mail, MessageCircle, Smartphone } from "lucide-react";
import { engagement } from "@store/analytics";
import { INPUT_ATTRS, VALIDATION_MESSAGES } from "@store/core";
import { safeNextPath, signInWithGoogle, useAuth, useEmailOtp, usePhoneOtp } from "@store/storefront-kit/react";
import { MOBILE_INPUT_MAX } from "@/components/store/checkout/india";
import { storeApi } from "@/lib/store";
import { CALLBACK_PATH, loadSupabase, type AuthProviders } from "@/lib/auth";
import type { SignInOptions } from "@/lib/sign-in-options";
import { keptSignInOptions, loadSignInOptions } from "@/lib/sign-in-options-client";
import { site } from "@/content/site";
import { cn } from "@/lib/cn";

type Channels = { whatsapp: boolean; sms: boolean };

const input =
  "h-11 w-full rounded-xl border border-forest-900/20 bg-white/80 px-4 text-base text-forest-950 lg:text-sm placeholder:text-ink-soft/60 focus:border-gold-500 focus:outline-none focus-visible:ring-3 focus-visible:ring-gold-500/30 aria-invalid:border-destructive";
const primaryButton =
  "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-forest-900 px-6 text-sm font-semibold text-ivory transition-colors hover:bg-forest-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 disabled:cursor-not-allowed disabled:opacity-60";
/**
 * Compact: tighter spacing below the desktop breakpoint, for the phone bottom sheet. The per-method
 * heading stays for screen readers but is hidden on screen, since the page heading and the button
 * already say what happens.
 */
const Compact = createContext(false);

/** The boxed look, for pages that don't give the form its own panel. */
const CARD = "rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-8";
const linkButton =
  "inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-medium text-gold-700 underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-ink-soft disabled:no-underline";

/** Records the sign-in and whether it created the account (first sign-in within the last 2 minutes). */
async function trackSignedIn(method: "phone_otp" | "email_otp") {
  const { data } = await (await loadSupabase()).auth.getUser();
  const created = data.user?.created_at ? Date.parse(data.user.created_at) : 0;
  engagement.signedIn({ method, isNewUser: Date.now() - created < 120_000 });
}

/**
 * Sign in or create an account (they are the same step). Shows only the methods that can work right
 * now: Google when the Supabase project has it on, a phone code when Supabase's Phone provider is on
 * and the API can deliver a code (WhatsApp first, else SMS), and an email code when the store has the
 * `email_login` feature flag on (Settings → Features) and Supabase's Email provider is on.
 */
export type SignInProps = {
  plain?: boolean;
  compact?: boolean;
  /** Where Google sign-in returns to. Defaults to the page's `?next=`, else the account. */
  next?: string;
  /** Called once signed in instead of navigating to `next` (the sign-in dialog closes itself here). */
  onDone?: () => void;
  /** The options already read on the server (getSignInOptions): the form shows at once instead of asking for them first. */
  initial?: SignInOptions;
};

export function SignIn({ plain = false, compact = false, next: nextOverride, onDone, initial }: SignInProps = {}) {
  use(browser("Sign-in reads the session and the sign-in options in the browser."));

  const router = useRouter();
  const search = useSearchParams();
  const next = nextOverride ?? safeNextPath(search.get("next"), "/account");
  const callbackError = search.get("error") === "callback";
  const { ready, signedIn } = useAuth();

  // Server-read options first; otherwise the copy this browser already read (the dialog, opened before).
  const [seed] = useState(() => initial ?? keptSignInOptions());
  const [providers, setProviders] = useState<AuthProviders | null>(seed?.providers ?? null);
  const [channels, setChannels] = useState<Channels>(seed?.channels ?? { whatsapp: false, sms: false });
  const [emailLogin, setEmailLogin] = useState(seed?.emailLogin ?? false);
  const [mode, setMode] = useState<"phone" | "email">("phone");
  const [googleError, setGoogleError] = useState("");
  const [googleBusy, setGoogleBusy] = useState(false);

  // Without server-read options (the dialog, or the API was down when the page was built), ask from the browser.
  // Read once per session (sign-in-options-client), so reopening the dialog doesn't fetch or flash a skeleton.
  useEffect(() => {
    if (initial) return;
    let alive = true;
    void loadSignInOptions().then((o) => {
      if (!alive) return;
      setProviders(o.providers);
      setChannels(o.channels);
      setEmailLogin(o.emailLogin);
    });
    return () => {
      alive = false;
    };
  }, [initial]);

  // Already signed in (or just finished): go where they were heading.
  useEffect(() => {
    if (!ready || !signedIn) return;
    if (onDone) onDone();
    else router.replace(next);
  }, [ready, signedIn, next, router, onDone]);

  const done = useCallback(
    (method: "phone_otp" | "email_otp") => {
      void trackSignedIn(method).catch(() => {});
      if (onDone) onDone();
      else router.replace(next);
      router.refresh();
    },
    [next, router, onDone],
  );

  const startGoogle = useCallback(async () => {
    setGoogleBusy(true);
    setGoogleError("");
    const err = await signInWithGoogle(loadSupabase, { callbackPath: CALLBACK_PATH, next });
    if (err) {
      setGoogleError(err);
      setGoogleBusy(false);
    }
  }, [next]);

  const phoneAvailable = !!providers?.phone && (channels.whatsapp || channels.sms);
  const emailAvailable = !!providers?.email && emailLogin;
  const active = phoneAvailable && (mode === "phone" || !emailAvailable) ? "phone" : emailAvailable ? "email" : null;

  if (!providers) return <SignInSkeleton plain={plain} />;

  return (
    <Compact.Provider value={compact}>
    <div className={plain ? undefined : CARD}>
      {callbackError && <Alert>We couldn’t finish signing you in with Google. Please try again.</Alert>}

      {!providers.google && !active && <Alert>Sign-in isn’t available right now. Please try again later.</Alert>}

      {providers.google && (
        <>
          <button
            type="button"
            disabled={googleBusy}
            onClick={() => void startGoogle()}
            className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-forest-900/20 bg-white px-6 text-sm font-semibold text-forest-950 transition-colors hover:bg-sage-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-500 disabled:cursor-wait disabled:opacity-70"
          >
            {googleBusy ? <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : <GoogleMark />}
            Continue with Google
          </button>
          {googleError && <Alert>{googleError}</Alert>}
          {active && (
            <div className={cn("my-5 flex items-center gap-4 text-[11px] uppercase tracking-[0.2em] text-ink-soft", compact && "max-lg:my-3.5")}>
              <span aria-hidden className="h-px flex-1 bg-forest-900/10" />
              or
              <span aria-hidden className="h-px flex-1 bg-forest-900/10" />
            </div>
          )}
        </>
      )}

      {active === "phone" ? (
        <PhoneForm
          channels={channels}
          onSignedIn={() => done("phone_otp")}
          onUseEmail={emailAvailable ? () => setMode("email") : undefined}
          onUseGoogle={providers.google ? startGoogle : undefined}
          googleBusy={googleBusy}
        />
      ) : active === "email" ? (
        <EmailForm onSignedIn={() => done("email_otp")} onUsePhone={phoneAvailable ? () => setMode("phone") : undefined} />
      ) : null}

      <p
        className={cn(
          "mt-5 border-t border-forest-900/10 pt-4 text-center text-xs text-ink-soft",
          compact && "max-lg:mt-4 max-lg:pt-3 max-lg:text-xs",
        )}
      >
        New to {site.name}? Signing in creates your account.
      </p>
    </div>
    </Compact.Provider>
  );
}

function PhoneForm({
  channels,
  onSignedIn,
  onUseEmail,
  onUseGoogle,
  googleBusy,
}: {
  channels: Channels;
  onSignedIn: () => void;
  /** Offered only when email sign-in is on. */
  onUseEmail?: () => void;
  /** Offered when the WhatsApp code doesn't arrive and there's no SMS fallback (number not on WhatsApp). */
  onUseGoogle?: () => Promise<void>;
  googleBusy?: boolean;
}) {
  const compact = useContext(Compact);
  const otp = usePhoneOtp({
    getSupabase: loadSupabase,
    requestSms: channels.sms ? (phone) => storeApi.auth.otpChannel(phone, "sms") : undefined,
    onSignedIn,
  });
  const onWhatsapp = channels.whatsapp && !otp.viaSms;
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // An empty number is only flagged after a submit; a wrong one once the field has been left.
  const phoneError =
    submitted && !otp.phone
      ? "Enter your mobile number."
      : touched && otp.phone.length > 0 && !otp.phoneValid
        ? VALIDATION_MESSAGES.inMobile
        : "";

  if (otp.step === "verify") {
    return (
      <CodeStep
        heading={onWhatsapp ? "Check WhatsApp" : "Check your messages"}
        sentTo={
          <>
            We sent a 6-digit code {onWhatsapp ? "on WhatsApp " : "by SMS "}to{" "}
            <span className="font-semibold text-forest-950 tabular-nums">{formatPhone(otp.sentTo)}</span>.
          </>
        }
        otp={otp}
        changeLabel="Change number"
        extra={
          channels.whatsapp &&
          otp.resendIn <= 30 &&
          (otp.canSendBySms ? (
            <button type="button" onClick={() => void otp.sendBySms()} disabled={otp.busy} className={linkButton}>
              <Smartphone aria-hidden className="size-4" />
              Didn’t get it? Send by SMS
            </button>
          ) : onUseGoogle ? (
            // No SMS: a number that isn't on WhatsApp never gets the code, so point to Google instead.
            <button type="button" onClick={() => void onUseGoogle()} disabled={googleBusy} className={linkButton}>
              <GoogleMark />
              Didn’t get it? Continue with Google
            </button>
          ) : null)
        }
        onUseOther={onUseEmail ? { label: "Use email instead", onClick: onUseEmail } : undefined}
      />
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        setSubmitted(true);
        if (otp.phoneValid && !otp.busy) void otp.sendCode();
      }}
    >
      <h2 className={cn("font-display text-lg text-forest-950", compact && "max-lg:sr-only")}>Sign in with your mobile</h2>
      <p className={cn("mt-1 text-[13px] leading-relaxed text-ink-soft", compact && "max-lg:hidden")}>
        {channels.whatsapp ? "We’ll send a code to your WhatsApp." : "We’ll send a code by SMS."}
      </p>
      <label htmlFor="signin-phone" className={cn("mb-1.5 mt-4 block text-[13px] font-medium text-forest-950", compact && "max-lg:mt-0")}>
        Mobile number
      </label>
      <div className="flex gap-2">
        <span className="grid h-11 shrink-0 place-items-center rounded-xl border border-forest-900/20 bg-cream/60 px-3.5 text-sm font-medium text-forest-950">
          +91
        </span>
        <input
          {...INPUT_ATTRS.inMobile}
          id="signin-phone"
          maxLength={MOBILE_INPUT_MAX}
          placeholder="98765 43210"
          value={otp.phone}
          onChange={(e) => otp.setPhone(e.target.value)}
          onBlur={() => setTouched(true)}
          aria-invalid={!!phoneError || undefined}
          aria-describedby={phoneError ? "signin-phone-error" : undefined}
          className={input}
          autoFocus
        />
      </div>
      {phoneError && (
        <p id="signin-phone-error" className="mt-1.5 text-sm text-destructive">
          {phoneError}
        </p>
      )}
      {otp.error && <Alert>{otp.error}</Alert>}
      <button type="submit" disabled={otp.busy} className={cn(primaryButton, "mt-4", compact && "max-lg:mt-3")}>
        {otp.busy ? <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : <MessageCircle aria-hidden className="size-5" />}
        {channels.whatsapp ? "Send code on WhatsApp" : "Send code by SMS"}
      </button>
      {onUseEmail && (
        <div className="mt-3 text-center">
          <button type="button" onClick={onUseEmail} className={linkButton}>
            <Mail aria-hidden className="size-4" />
            Use email instead
          </button>
        </div>
      )}
    </form>
  );
}

function EmailForm({ onSignedIn, onUsePhone }: { onSignedIn: () => void; onUsePhone?: () => void }) {
  const compact = useContext(Compact);
  const otp = useEmailOtp({ getSupabase: loadSupabase, onSignedIn });
  const [touched, setTouched] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const emailError =
    submitted && !otp.email
      ? "Enter your email address."
      : touched && otp.email.length > 0 && !otp.emailValid
        ? VALIDATION_MESSAGES.email
        : "";

  if (otp.step === "verify") {
    return (
      <CodeStep
        heading="Check your email"
        sentTo={
          <>
            We sent a 6-digit code to <span className="font-semibold text-forest-950">{otp.sentTo}</span>. It can take a
            minute; check spam too.
          </>
        }
        otp={otp}
        changeLabel="Change email"
        onUseOther={onUsePhone ? { label: "Use mobile number instead", onClick: onUsePhone } : undefined}
      />
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        setSubmitted(true);
        if (otp.emailValid && !otp.busy) void otp.sendCode();
      }}
    >
      <h2 className={cn("font-display text-lg text-forest-950", compact && "max-lg:sr-only")}>Sign in with email</h2>
      <p className={cn("mt-1 text-[13px] leading-relaxed text-ink-soft", compact && "max-lg:hidden")}>We’ll email you a one-time code. No password needed.</p>
      <label htmlFor="signin-email" className={cn("mb-1.5 mt-4 block text-[13px] font-medium text-forest-950", compact && "max-lg:mt-0")}>
        Email
      </label>
      <input
        {...INPUT_ATTRS.email}
        id="signin-email"
        placeholder="name@example.com"
        value={otp.email}
        onChange={(e) => otp.setEmail(e.target.value.trim())}
        onBlur={() => setTouched(true)}
        aria-invalid={!!emailError || undefined}
        aria-describedby={emailError ? "signin-email-error" : undefined}
        className={input}
        autoFocus
      />
      {emailError && (
        <p id="signin-email-error" className="mt-1.5 text-sm text-destructive">
          {emailError}
        </p>
      )}
      {otp.error && <Alert>{otp.error}</Alert>}
      <button type="submit" disabled={otp.busy} className={cn(primaryButton, "mt-4", compact && "max-lg:mt-3")}>
        {otp.busy ? <Loader2 aria-hidden className="size-5 animate-spin motion-reduce:animate-none" /> : <Mail aria-hidden className="size-5" />}
        Email me a code
      </button>
      {onUsePhone && (
        <div className="mt-3 text-center">
          <button type="button" onClick={onUsePhone} className={linkButton}>
            <Smartphone aria-hidden className="size-4" />
            Use mobile number instead
          </button>
        </div>
      )}
    </form>
  );
}

interface CodeOtp {
  code: string;
  setCode: (v: string) => void;
  busy: boolean;
  error: string;
  notice: string;
  resendIn: number;
  resend: () => Promise<void> | void;
  restart: () => void;
}

/** The shared "enter the code" step. The code submits itself once all 6 digits are in. */
function CodeStep({
  heading,
  sentTo,
  otp,
  changeLabel,
  extra,
  onUseOther,
}: {
  heading: string;
  sentTo: ReactNode;
  otp: CodeOtp;
  changeLabel: string;
  extra?: ReactNode;
  onUseOther?: { label: string; onClick: () => void };
}) {
  const compact = useContext(Compact);
  return (
    <div>
      <button type="button" onClick={otp.restart} className={cn(linkButton, "-ml-1 mb-2 min-h-9 text-forest-900")}>
        <ArrowLeft aria-hidden className="size-4" />
        {changeLabel}
      </button>
      <h2 className="font-display text-lg text-forest-950">{heading}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{sentTo}</p>
      <label htmlFor="signin-code" className={cn("mb-1.5 mt-4 block text-[13px] font-medium text-forest-950", compact && "max-lg:mt-3")}>
        Verification code
      </label>
      <div className="relative">
        <input
          {...INPUT_ATTRS.otp}
          id="signin-code"
          value={otp.code}
          onChange={(e) => otp.setCode(e.target.value)}
          disabled={otp.busy}
          aria-invalid={!!otp.error || undefined}
          aria-describedby={otp.error ? "signin-code-error" : undefined}
          className={cn(input, "h-12 text-center font-display text-xl tracking-[0.6em] tabular-nums lg:text-xl")}
          autoFocus
        />
        {otp.busy && (
          <Loader2
            aria-label="Checking the code"
            className="absolute right-4 top-1/2 size-5 -translate-y-1/2 animate-spin text-gold-700 motion-reduce:animate-none"
          />
        )}
      </div>
      {otp.error && <Alert id="signin-code-error">{otp.error}</Alert>}
      <p aria-live="polite" className="mt-2 min-h-5 text-sm text-forest-900">
        {otp.notice}
      </p>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <button type="button" onClick={() => void otp.resend()} disabled={otp.busy || otp.resendIn > 0} className={linkButton}>
          {otp.resendIn > 0 ? `Resend code in ${otp.resendIn}s` : "Resend code"}
        </button>
        {extra}
      </div>
      {onUseOther && (
        <div className="mt-1">
          <button type="button" onClick={onUseOther.onClick} className={linkButton}>
            {onUseOther.label}
          </button>
        </div>
      )}
    </div>
  );
}

function Alert({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p
      id={id}
      role="alert"
      className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5 text-sm text-destructive"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function SignInSkeleton({ plain = false }: { plain?: boolean } = {}) {
  return (
    <div aria-busy="true" aria-label="Loading sign-in options" className={plain ? undefined : CARD}>
      <div className="h-11 animate-pulse rounded-full bg-cream motion-reduce:animate-none" />
      <div className="mt-8 h-6 w-2/3 animate-pulse rounded bg-cream motion-reduce:animate-none" />
      <div className="mt-6 h-11 animate-pulse rounded-xl bg-cream motion-reduce:animate-none" />
      <div className="mt-5 h-11 animate-pulse rounded-full bg-cream motion-reduce:animate-none" />
    </div>
  );
}

/** "+919876543210" → "+91 98765 43210". */
function formatPhone(e164: string) {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}

/** Google's "G" mark, in its brand colours (required by Google's sign-in branding rules). */
function GoogleMark() {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-5">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
