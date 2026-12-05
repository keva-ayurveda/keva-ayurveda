import { useState } from 'react';
import { ToggleRight } from 'lucide-react';
import { useFeatureFlags, useSetFeatureFlag } from '../lib/queries';
import { BlockSkeleton } from './Skeleton';

/**
 * Settings → Features: one switch per store-wide feature flag. Each switch saves on its own
 * (not with the settings form), so turning a feature off takes effect within seconds.
 * Owner only, matching the API (settings.payment); everyone else sees the state read-only.
 */
export function FeatureFlagsCard({ canEdit }: { canEdit: boolean }) {
  const { data: flags, isLoading, error } = useFeatureFlags();
  const setFlag = useSetFeatureFlag();
  const [err, setErr] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  async function toggle(key: string, enabled: boolean) {
    setErr('');
    setPending(key);
    try {
      await setFlag.mutateAsync({ key, enabled });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not change that feature. Try again.');
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 className="sec-title" style={{ marginTop: 0 }}>
        <ToggleRight className="sec-ico" size={18} aria-hidden="true" />
        Features
      </h3>
      <p className="field-hint" style={{ marginTop: -4, marginBottom: 12 }}>
        Switch whole features on or off for the store. A feature that is off is hidden in the shop and
        refused at checkout, whatever its own settings below say.
      </p>
      {error && <div className="err">{String(error)}</div>}
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {isLoading ? (
        <BlockSkeleton />
      ) : (
        <ul className="flag-list">
          {(flags ?? []).map((f) => {
            const busy = pending === f.key;
            const id = `flag-${f.key}`;
            return (
              <li key={f.key} className="flag-row">
                <div className="flag-text">
                  <span id={`${id}-label`} className="flag-label">
                    {f.label}
                  </span>
                  <span id={`${id}-desc`} className="field-hint">
                    {f.description}
                  </span>
                </div>
                <span className={`flag-state ${f.enabled ? 'on' : 'off'}`} aria-hidden="true">
                  {f.enabled ? 'On' : 'Off'}
                </span>
                <button
                  type="button"
                  role="switch"
                  className="switch"
                  aria-checked={f.enabled}
                  aria-labelledby={`${id}-label`}
                  aria-describedby={`${id}-desc`}
                  aria-busy={busy}
                  disabled={!canEdit || busy}
                  onClick={() => toggle(f.key, !f.enabled)}
                >
                  <span className="switch-thumb" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!canEdit && <p className="muted" style={{ marginBottom: 0 }}>Only an owner can switch features on or off.</p>}
    </div>
  );
}
