import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { flag } from '../lib/field-attrs';

/** Same policy the API applies to staff passwords: 12+, and bcrypt ignores bytes past 72. */
const PASSWORD_MIN = 12;
const PASSWORD_MAX = 72;

export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    const form = e.currentTarget;
    // The form is `noValidate`: the length rule and the match are flagged on their fields, then
    // checkValidity reports every broken control and lib/inline-validation shows its message.
    flag(
      form,
      'password',
      password.length < PASSWORD_MIN || password.length > PASSWORD_MAX
        ? `Use ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`
        : null,
    );
    flag(form, 'confirm', confirm && password !== confirm ? 'Passwords don’t match.' : null);
    if (!form.checkValidity()) {
      form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase!.auth.updateUser({ password });
      if (error) throw error;
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : String(e2));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal-panel">
        <h3>Change password</h3>
        <form onSubmit={submit} noValidate>
          {err && (
            <div className="err" role="alert">
              {err}
            </div>
          )}
          <div className="field">
            <label>New password</label>
            <input
              className="input"
              name="password"
              type="password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => {
                // The confirmation is checked against this one, so its flag lapses as well.
                e.currentTarget.setCustomValidity('');
                if (e.currentTarget.form) flag(e.currentTarget.form, 'confirm', null);
                setPassword(e.target.value);
              }}
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              required
            />
          </div>
          <div className="field">
            <label>Confirm password</label>
            <input
              className="input"
              name="confirm"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => {
                e.currentTarget.setCustomValidity('');
                setConfirm(e.target.value);
              }}
              minLength={PASSWORD_MIN}
              maxLength={PASSWORD_MAX}
              required
            />
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
            <button className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
