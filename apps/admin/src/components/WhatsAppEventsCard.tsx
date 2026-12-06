import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useSaveWhatsAppOrderEvents, useWhatsAppOrderEvents } from '../lib/queries';
import { EVENT_LABELS } from '../lib/status';
import { BlockSkeleton } from './Skeleton';

/**
 * Settings → WhatsApp order updates: which order events message the customer automatically.
 * Each switch saves on its own. A switched-off event is logged as "skipped" on the order, and
 * staff can still send it by hand from the order's WhatsApp card.
 * Owners and managers (settings.manage on the API); everyone else sees it read-only.
 */
export function WhatsAppEventsCard({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, error } = useWhatsAppOrderEvents();
  const save = useSaveWhatsAppOrderEvents();
  const [err, setErr] = useState('');
  const [pending, setPending] = useState<string | null>(null);

  async function toggle(event: string, enabled: boolean) {
    if (!data) return;
    setErr('');
    setPending(event);
    const next = enabled ? [...data.events, event] : data.events.filter((e) => e !== event);
    try {
      await save.mutateAsync(next);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 className="sec-title" style={{ marginTop: 0 }}>
        <MessageCircle className="sec-ico" size={18} aria-hidden="true" />
        WhatsApp order updates
      </h3>
      <p className="field-hint" style={{ marginTop: -4, marginBottom: 12 }}>
        Choose which order updates customers get on WhatsApp automatically. Each needs its approved template
        in WhatsApp Manager. Customers who reply STOP get none until they reply START.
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
          {(data?.all ?? []).map((event) => {
            const on = data?.events.includes(event) ?? false;
            const busy = pending === event;
            const id = `wa-event-${event}`;
            return (
              <li key={event} className="flag-row">
                <div className="flag-text">
                  <span id={`${id}-label`} className="flag-label">
                    {EVENT_LABELS[event] ?? event.replace(/_/g, ' ')}
                  </span>
                </div>
                <span className={`flag-state ${on ? 'on' : 'off'}`} aria-hidden="true">
                  {on ? 'On' : 'Off'}
                </span>
                <button
                  type="button"
                  role="switch"
                  className="switch"
                  aria-checked={on}
                  aria-labelledby={`${id}-label`}
                  aria-busy={busy}
                  disabled={!canEdit || pending !== null}
                  onClick={() => toggle(event, !on)}
                >
                  <span className="switch-thumb" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!canEdit && <p className="muted" style={{ marginBottom: 0 }}>Only an owner or manager can change these.</p>}
    </div>
  );
}
