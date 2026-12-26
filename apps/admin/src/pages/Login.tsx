import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { BRAND_LOGO, BRAND_NAME } from '../lib/brand';
import { fieldAttrs } from '../lib/field-attrs';

export default function Login() {
  const { signIn, session } = useAuth();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session) nav('/', { replace: true });
  }, [session, nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      await signIn(email, password);
      nav('/', { replace: true });
    } catch {
      setErr('Invalid email or password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="box" onSubmit={submit}>
        <div className="brand-lockup">
          {/* Same mark as the shell sidebar, so sign-in shares the brand lockup. */}
          <img className="brand-mark" src={BRAND_LOGO} alt="" aria-hidden="true" />
          <span className="brand">{BRAND_NAME.toUpperCase()}</span>
        </div>
        <div className="sub">Admin sign in</div>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field">
          <label>Email</label>
          <input
            className="input"
            {...fieldAttrs.email}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label>Password</label>
          <input
            className="input"
            type="password"
            autoComplete="current-password"
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
