'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { engagement } from '@store/analytics';
import { checkPhone, isEmail } from '@store/core';

/**
 * Supabase is supplied lazily by the client repo (usually `() => import('./supabase').then(m => m.createClient())`),
 * so the ~53kB supabase-js bundle stays out of the first load of pages nobody signs in on.
 */
export type GetSupabase = () => Promise<SupabaseClient>;

/** A short, non-identifying code for analytics: Supabase's own `code` where it has one. */
export function authReason(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  if (code) return code;
  const raw = err instanceof Error ? err.message : '';
  if (/token has expired|expired|invalid|incorrect/i.test(raw)) return 'invalid_or_expired_code';
  if (/rate limit|too many|security purposes/i.test(raw)) return 'rate_limited';
  return 'unknown';
}

/** Map known-safe Supabase Auth messages to friendly copy; never surface anything else verbatim. */
export function authErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : '';
  // Supabase answers a mistyped code and a stale one with the identical "Token has expired or is invalid".
  if (/token has expired|expired|invalid|incorrect/i.test(raw))
    return 'That code is incorrect or has expired. Check it, or request a new one.';
  if (/rate limit|too many|security purposes/i.test(raw))
    return 'Too many attempts. Please wait a minute and try again.';
  if (/signups not allowed|disabled/i.test(raw)) return 'Sign-in is temporarily unavailable. Please try again shortly.';
  if (/provider|delivery|send|mail/i.test(raw)) return 'We couldn’t send the code right now. Please try again in a moment.';
  return 'Something went wrong. Please try again.';
}

/** Only same-origin relative paths; an absolute URL in `?next=` would be an open redirect. */
export function safeNextPath(next: string | null | undefined, fallback = '/'): string {
  return next && /^\/(?!\/)/.test(next) ? next : fallback;
}

interface AuthState {
  session: Session | null;
  accessToken: string | null;
  /** False until the first session check resolves, so UI doesn't flash a wrong signed-in state. */
  ready: boolean;
  signedIn: boolean;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ getSupabase, children }: { getSupabase: GetSupabase; children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const getRef = useRef(getSupabase);
  getRef.current = getSupabase;

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;
    void (async () => {
      let supabase: SupabaseClient;
      try {
        supabase = await getRef.current();
      } catch {
        // A failed chunk or bad env must not leave every consumer waiting on a session that never lands.
        if (!cancelled) setReady(true);
        return;
      }
      if (cancelled) return;
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      setSession(data.session);
      setReady(true);
      const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
      unsubscribe = () => sub.subscription.unsubscribe();
      if (cancelled) unsubscribe();
    })();
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const signOut = useCallback(async () => {
    const supabase = await getRef.current();
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthState>(
    () => ({ session, accessToken: session?.access_token ?? null, ready, signedIn: !!session, signOut }),
    [session, ready, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(AuthContext);
  if (!c) throw new Error('useAuth must be used within AuthProvider');
  return c;
}

export interface EmailOtpOptions {
  getSupabase: GetSupabase;
  /** Matches Supabase's per-identifier throttle; resending sooner just errors. */
  resendSeconds?: number;
  /** Digits in the code (Supabase default 6). Verification fires automatically once complete. */
  codeLength?: number;
  /** Called after a successful verify; the UI should refresh server components and navigate. */
  onSignedIn: () => void;
}

/**
 * Passwordless email-code sign-in state machine. Sign-in IS signup (shouldCreateUser), so there is
 * no separate "create account" path. The UI renders `step`: enter the email, then the code.
 */
export function useEmailOtp({ getSupabase, resendSeconds = 60, codeLength = 6, onSignedIn }: EmailOtpOptions) {
  const [step, setStep] = useState<'identify' | 'verify'>('identify');
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const attempted = useRef('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // The shared email rule (@store/core), the same one the API applies.
  const emailValid = isEmail(email);

  const sendCode = useCallback(
    async (opts: { resend?: boolean } = {}) => {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const supabase = await getSupabase();
        const { error: e } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
        if (e) throw e;
        engagement.authCodeRequested({ method: 'email_otp', resend: opts.resend });
        setSentTo(email);
        setStep('verify');
        setResendIn(resendSeconds);
        setCode('');
        attempted.current = '';
        if (opts.resend) setNotice('New code sent.');
      } catch (err) {
        engagement.authFailed({ method: 'email_otp', stage: 'send', reason: authReason(err) });
        setError(authErrorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [email, getSupabase, resendSeconds],
  );

  const verify = useCallback(
    async (token: string) => {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const supabase = await getSupabase();
        const { error: e } = await supabase.auth.verifyOtp({ email: sentTo, token, type: 'email' });
        if (e) throw e;
        onSignedIn();
      } catch (err) {
        engagement.authFailed({ method: 'email_otp', stage: 'verify', reason: authReason(err) });
        setError(authErrorMessage(err));
        setCode('');
        attempted.current = '';
      } finally {
        setBusy(false);
      }
    },
    [sentTo, getSupabase, onSignedIn],
  );

  // Submit the moment the code is complete; making the shopper press a button for it is a wasted tap.
  useEffect(() => {
    if (step !== 'verify' || busy) return;
    if (code.length !== codeLength || attempted.current === code) return;
    attempted.current = code;
    void verify(code);
  }, [code, step, busy, codeLength, verify]);

  const restart = useCallback(() => {
    setStep('identify');
    setCode('');
    setError('');
    setNotice('');
  }, []);

  return {
    step, email, setEmail, emailValid, sentTo, code, setCode: (v: string) => setCode(v.replace(/\D/g, '').slice(0, codeLength)),
    busy, error, notice, resendIn, sendCode, resend: () => sendCode({ resend: true }), verify, restart,
  };
}

export interface PhoneOtpOptions {
  getSupabase: GetSupabase;
  /** Asks the API to send this phone's next code by SMS (`api.auth.otpChannel`). Omit when SMS isn't set up. */
  requestSms?: (phoneE164: string) => Promise<unknown>;
  /** Country calling code without "+". India: a 10-digit mobile; elsewhere the shared international rule (`checkPhone`). */
  countryCode?: string;
  resendSeconds?: number;
  codeLength?: number;
  onSignedIn: () => void;
}

/**
 * Passwordless phone sign-in. Supabase generates the code and our Send SMS hook delivers it: on
 * WhatsApp when the store has that on, else by SMS (see docs/auth-otp.md). Sign-in IS signup.
 * `sendBySms()` is the "Didn't get it? Send by SMS" escape hatch: it asks the API to route this
 * phone's codes to SMS, then requests a new one.
 */
export function usePhoneOtp({
  getSupabase,
  requestSms,
  countryCode = '91',
  resendSeconds = 60,
  codeLength = 6,
  onSignedIn,
}: PhoneOtpOptions) {
  const [step, setStep] = useState<'identify' | 'verify'>('identify');
  /** National number as typed, digits only. */
  const [phone, setPhoneRaw] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [resendIn, setResendIn] = useState(0);
  const [viaSms, setViaSms] = useState(false);
  const attempted = useRef('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const phoneValid = checkPhone(phone, countryCode) === null;
  const e164 = `+${countryCode}${phone}`;

  const sendCode = useCallback(
    async (opts: { resend?: boolean; sms?: boolean } = {}) => {
      const to = opts.resend ? sentTo : e164;
      setBusy(true);
      setError('');
      setNotice('');
      try {
        if (opts.sms && requestSms) await requestSms(to);
        const supabase = await getSupabase();
        const { error: e } = await supabase.auth.signInWithOtp({ phone: to, options: { shouldCreateUser: true } });
        if (e) throw e;
        engagement.authCodeRequested({ method: 'phone_otp', resend: opts.resend, ...(opts.sms ? { channel: 'sms' as const } : {}) });
        setSentTo(to);
        setStep('verify');
        setResendIn(resendSeconds);
        setCode('');
        attempted.current = '';
        if (opts.sms) {
          setViaSms(true);
          setNotice('New code sent by SMS.');
        } else if (opts.resend) setNotice('New code sent.');
      } catch (err) {
        engagement.authFailed({ method: 'phone_otp', stage: 'send', reason: authReason(err) });
        setError(authErrorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [e164, sentTo, getSupabase, requestSms, resendSeconds],
  );

  const verify = useCallback(
    async (token: string) => {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const supabase = await getSupabase();
        const { error: e } = await supabase.auth.verifyOtp({ phone: sentTo, token, type: 'sms' });
        if (e) throw e;
        onSignedIn();
      } catch (err) {
        engagement.authFailed({ method: 'phone_otp', stage: 'verify', reason: authReason(err) });
        setError(authErrorMessage(err));
        setCode('');
        attempted.current = '';
      } finally {
        setBusy(false);
      }
    },
    [sentTo, getSupabase, onSignedIn],
  );

  useEffect(() => {
    if (step !== 'verify' || busy) return;
    if (code.length !== codeLength || attempted.current === code) return;
    attempted.current = code;
    void verify(code);
  }, [code, step, busy, codeLength, verify]);

  const restart = useCallback(() => {
    setStep('identify');
    setCode('');
    setError('');
    setNotice('');
    setViaSms(false);
  }, []);

  return {
    step,
    phone,
    /** Keeps digits only, drops a leading +91/0, and caps the length. */
    setPhone: (v: string) => {
      let d = v.replace(/\D/g, '');
      if (countryCode === '91' && d.length > 10) d = d.replace(/^(91|0)/, '');
      setPhoneRaw(d.slice(0, countryCode === '91' ? 10 : 14));
    },
    phoneValid,
    sentTo,
    code,
    setCode: (v: string) => setCode(v.replace(/\D/g, '').slice(0, codeLength)),
    busy,
    error,
    notice,
    resendIn,
    /** True once the shopper switched to SMS, so the UI stops saying "on WhatsApp". */
    viaSms,
    canSendBySms: !!requestSms && !viaSms,
    sendCode,
    resend: () => sendCode({ resend: true }),
    sendBySms: () => sendCode({ resend: true, sms: true }),
    verify,
    restart,
  };
}

/** Start Google OAuth. `callbackPath` is the storefront route that exchanges the code (e.g. "/auth/callback"). */
export async function signInWithGoogle(
  getSupabase: GetSupabase,
  opts: { callbackPath: string; next?: string },
): Promise<string | null> {
  engagement.authCodeRequested({ method: 'google' });
  try {
    const supabase = await getSupabase();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}${opts.callbackPath}?next=${encodeURIComponent(safeNextPath(opts.next))}`,
      },
    });
    if (error) throw error;
    return null; // success: the page is already navigating away
  } catch (err) {
    engagement.authFailed({ method: 'google', stage: 'oauth', reason: authReason(err) });
    return authErrorMessage(err);
  }
}
