import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { digitsOf } from '@store/core';
import { supabase } from '../lib/supabase';
import { BRAND_LOGO, BRAND_NAME } from '../lib/brand';
import { fieldAttrs } from '../lib/field-attrs';

type Step =
  | { kind: 'loading' }
  | { kind: 'challenge'; factorId: string }
  | { kind: 'enroll'; factorId: string; qr: string; secret: string }
  | { kind: 'error'; message: string };

/**
 * Supabase returns the QR as `data:image/svg+xml;utf-8,<raw svg>`. Raw `#` and `%` in that SVG
 * can truncate the data URL in some browsers, so the markup is percent-encoded before use.
 */
function qrSrc(qr: string): string {
  const prefix = 'data:image/svg+xml;utf-8,';
  return qr.startsWith(prefix) ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr.slice(prefix.length))}` : qr;
}

/**
 * Second sign-in step for staff. A staff member with a verified authenticator gets a code
 * prompt; one without gets an enrolment screen (QR code + secret) that ends in the same
 * verification, after which the session is aal2 and the shell opens.
 */
export default function Mfa() {
  const { session, loading, mfaPending, signOut } = useAuth();
  const nav = useNavigate();
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // Enrolment creates a factor server-side; StrictMode's double effect must not create two.
  const startedFor = useRef<string | null>(null);

  useEffect(() => {
    if (loading) return;
    if (!session) nav('/login', { replace: true });
    else if (!mfaPending) nav('/', { replace: true });
  }, [loading, session, mfaPending, nav]);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!supabase || !userId || !mfaPending || startedFor.current === userId) return;
    startedFor.current = userId;
    const auth = supabase.auth;
    (async () => {
      const { data, error } = await auth.mfa.listFactors();
      if (error) return setStep({ kind: 'error', message: error.message });
      const verified = data.totp[0];
      if (verified) return setStep({ kind: 'challenge', factorId: verified.id });

      // A half-finished enrolment (tab closed before the first code) is useless — its QR code is
      // gone — and blocks a new one with the same name, so clear it before starting over.
      for (const f of data.all) {
        if (f.factor_type === 'totp' && f.status === 'unverified') await auth.mfa.unenroll({ factorId: f.id });
      }
      const { data: enrolled, error: enrollError } = await auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `${BRAND_NAME} admin`,
      });
      if (enrollError) return setStep({ kind: 'error', message: enrollError.message });
      setStep({
        kind: 'enroll',
        factorId: enrolled.id,
        qr: qrSrc(enrolled.totp.qr_code),
        secret: enrolled.totp.secret,
      });
    })();
  }, [userId, mfaPending]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || (step.kind !== 'challenge' && step.kind !== 'enroll')) return;
    setErr('');
    setBusy(true);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: step.factorId,
      });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: step.factorId,
        challengeId: challenge.id,
        code: code.trim(),
      });
      if (verifyError) throw verifyError;
      // The verified session arrives through onAuthStateChange; the effect above then routes on.
    } catch {
      setErr('That code didn’t match. Use the current 6-digit code, and check your phone’s clock is set automatically.');
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="box" onSubmit={verify}>
        <div className="brand-lockup">
          <img className="brand-mark" src={BRAND_LOGO} alt="" aria-hidden="true" />
          <span className="brand">{BRAND_NAME.toUpperCase()}</span>
        </div>
        <div className="sub">{step.kind === 'enroll' ? 'Set up two-factor sign-in' : 'Two-factor sign-in'}</div>

        {step.kind === 'loading' && <p className="muted">Checking your authenticator…</p>}

        {step.kind === 'error' && (
          <div className="err">Couldn’t start two-factor sign-in: {step.message}</div>
        )}

        {step.kind === 'enroll' && (
          <div className="mfa-enroll">
            <p className="mfa-copy">
              Staff accounts need an authenticator app (Google Authenticator, 1Password, Authy…).
              Scan this code with it, then enter the 6-digit code it shows.
            </p>
            <img className="mfa-qr" src={step.qr} alt="QR code to add this account to an authenticator app" />
            <div className="field">
              <label>Can’t scan? Enter this key instead</label>
              <code className="mfa-secret">{step.secret}</code>
            </div>
          </div>
        )}

        {step.kind === 'challenge' && (
          <p className="mfa-copy">Enter the 6-digit code from your authenticator app.</p>
        )}

        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}

        {(step.kind === 'challenge' || step.kind === 'enroll') && (
          <>
            <div className="field">
              <label>Code</label>
              <input
                className="input mfa-code"
                {...fieldAttrs.otp}
                autoFocus
                value={code}
                onChange={(e) => setCode(digitsOf(e.target.value).slice(0, 6))}
                required
              />
            </div>
            <button className="btn btn-primary" disabled={busy || code.length !== 6}>
              {busy ? 'Verifying…' : 'Verify'}
            </button>
          </>
        )}

        <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
          Sign out
        </button>
      </form>
    </div>
  );
}
