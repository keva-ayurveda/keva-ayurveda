import { useEffect, useRef, useState } from 'react';
import { BellRing } from 'lucide-react';
import { useSaveWhatsAppReminders, useWhatsAppReminders } from '../lib/queries';
import { BlockSkeleton } from './Skeleton';

const HOURS_MESSAGE = 'Enter up to three whole numbers of hours between 1 and 168, separated by commas.';

/**
 * Settings → Appointment reminders: a WhatsApp reminder (the approved `appointment_reminder`
 * template) and an email before each confirmed appointment (the email: appointments, Keva-owned module, see
 * APPOINTMENTS.md). Off by default. Owners and managers can change it
 * (settings.manage on the API); everyone else sees it read-only.
 */
export function WhatsAppRemindersCard({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, error } = useWhatsAppReminders();
  const save = useSaveWhatsAppReminders();
  const [hours, setHours] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const hoursRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (data) setHours(data.hoursBefore.join(', '));
  }, [data]);

  /** "24, 2" → [24, 2], or null when any entry isn't a whole number of hours from 1 to 168. */
  function parseHours(text: string): number[] | null {
    const parts = text
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    if (!parts.length || parts.length > 3) return null;
    const nums = parts.map(Number);
    return nums.every((n) => Number.isInteger(n) && n >= 1 && n <= 168) ? nums : null;
  }

  async function submit(enabled: boolean) {
    setErr('');
    setOk('');
    const hoursBefore = parseHours(hours);
    // No <form> here: the message goes on the field itself through the constraint validation API,
    // and lib/inline-validation shows it under the field when checkValidity fires `invalid`.
    const input = hoursRef.current;
    input?.setCustomValidity(hoursBefore ? '' : HOURS_MESSAGE);
    if (!hoursBefore) {
      input?.checkValidity();
      input?.focus();
      return;
    }
    try {
      await save.mutateAsync({ enabled, hoursBefore });
      setOk('Saved');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save. Try again.');
    }
  }

  const on = data?.enabled ?? false;
  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 className="sec-title" style={{ marginTop: 0 }}>
        <BellRing className="sec-ico" size={18} aria-hidden="true" />
        Appointment reminders
      </h3>
      <p className="field-hint" style={{ marginTop: -4, marginBottom: 12 }}>
        Send a reminder by WhatsApp and by email before each confirmed appointment. The WhatsApp one needs the
        approved appointment_reminder template in WhatsApp Manager; the email goes to the address on the booking. A
        cancelled or moved appointment never gets the old reminder; customers who replied STOP get no WhatsApp.
      </p>
      {error && <div className="err">{String(error)}</div>}
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}
      {isLoading ? (
        <BlockSkeleton />
      ) : (
        <>
          <ul className="flag-list">
            <li className="flag-row">
              <div className="flag-text">
                <span id="wa-reminders-label" className="flag-label">
                  Send reminders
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
                aria-labelledby="wa-reminders-label"
                aria-busy={save.isPending}
                disabled={!canEdit || save.isPending}
                onClick={() => submit(!on)}
              >
                <span className="switch-thumb" />
              </button>
            </li>
          </ul>
          <div className="field" style={{ marginTop: 12, marginBottom: 8 }}>
            <label htmlFor="wa-reminder-hours">Hours before the appointment</label>
            <input
              id="wa-reminder-hours"
              ref={hoursRef}
              className="input"
              value={hours}
              disabled={!canEdit}
              inputMode="numeric"
              autoComplete="off"
              maxLength={13}
              placeholder="24"
              onChange={(e) => {
                e.currentTarget.setCustomValidity('');
                setHours(e.target.value);
              }}
            />
            <span className="field-hint">For example 24, or 24, 2 for two reminders.</span>
          </div>
          {canEdit && (
            <button
              type="button"
              className="btn"
              disabled={save.isPending || hours === data?.hoursBefore.join(', ')}
              onClick={() => submit(on)}
            >
              Save hours
            </button>
          )}
        </>
      )}
      {!canEdit && <p className="muted" style={{ marginBottom: 0 }}>Only an owner or manager can change these.</p>}
    </div>
  );
}
