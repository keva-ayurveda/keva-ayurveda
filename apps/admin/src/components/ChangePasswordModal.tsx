import { useState } from 'react';
import { supabase } from '../lib/supabase';

export default function ChangePasswordModal({ onClose }: { onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    // Same policy the API applies to staff passwords: 12+, and bcrypt ignores bytes past 72.
    if (password.length < 12 || password.length > 72) return setErr('Use 12 to 72 characters.');
    if (password !== confirm) return setErr('Passwords don’t match.');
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
        <form onSubmit={submit}>
          {err && <div className="err">{err}</div>}
          <div className="field">
            <label>New password</label>
            <input
              className="input"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={12}
              maxLength={72}
              required
            />
          </div>
          <div className="field">
            <label>Confirm password</label>
            <input
              className="input"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              minLength={12}
              maxLength={72}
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
