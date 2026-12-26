// consent (Keva-owned, see CONSENT.md)
import type { AdminAppointment, ConsentView } from '../../lib/api';
import { keepMeridiem } from '../../components/inventory/format';

const when = (iso: string) =>
  keepMeridiem(new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }));

/** The consent a booking points at; or, for the few saved on 24 Dec 2026 before the consents table, `answers._consent`. */
function consentOf(item: Pick<AdminAppointment, 'consent' | 'answers'>): (Partial<ConsentView> & { at?: string }) | null {
  if (item.consent) return { ...item.consent, at: item.consent.createdAt };
  const old = item.answers?._consent as { contact?: unknown; updates?: unknown; at?: unknown; version?: unknown } | undefined;
  if (!old || typeof old !== 'object') return null;
  return {
    contact: old.contact === true,
    updates: old.updates === true,
    at: typeof old.at === 'string' ? old.at : undefined,
    wordingVersion: typeof old.version === 'string' ? old.version : null,
  };
}

/**
 * The form's two tick boxes, as the customer submitted them, with the consent's code (consents table; the wording is
 * CONSENT_WORDING in apps/api/src/lib/consent.ts). Rows for a `<dl className="kv">`; nothing for a request saved
 * without them (the chat, WhatsApp, older forms).
 */
export function ConsentRows({ item }: { item: Pick<AdminAppointment, 'consent' | 'answers'> }) {
  const c = consentOf(item);
  if (!c) return null;
  const yes = (v: boolean | null | undefined) => (v === true ? 'Yes' : v === false ? 'No' : 'Not asked');
  const at = c.at && !Number.isNaN(Date.parse(c.at)) ? when(c.at) : null;
  return (
    <>
      <dt>Contact consent</dt>
      <dd>
        {yes(c.contact)} <span className="muted">· may call, overrides DND</span>
      </dd>
      <dt>Confirmations</dt>
      <dd>
        {yes(c.updates)} <span className="muted">· booking and payment messages</span>
      </dd>
      {(at || c.code) && (
        <>
          <dt>Consent given</dt>
          <dd>
            {at}
            {c.code && <span className="muted"> · {c.code}</span>}
            {c.wordingVersion && <span className="muted"> · wording {c.wordingVersion}</span>}
          </dd>
        </>
      )}
    </>
  );
}
