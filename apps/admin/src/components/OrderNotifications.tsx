import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useOrderNotifications, type OrderNotification } from '../lib/queries';
import { EVENT_LABELS } from '../lib/status';
import type { ConsentView } from '../lib/api';
import { keepMeridiem } from './inventory/format';

/**
 * Customer-notification panel for the order detail page.
 *
 * Exists because a send is invisible otherwise: the order timeline records that we tried, but not
 * whether the message reached the customer, why it failed, or how to send it again. That is the
 * first thing support needs when someone says "I never got my tracking message".
 */


/** Older rows predate the payload.event field, so fall back to the template name. */
const TEMPLATE_TO_EVENT: Record<string, string> = {
  order_confirmation: 'order_confirmed',
  cod_confirm: 'cod_confirm',
  delivery_update: 'order_shipped',
  out_for_delivery: 'out_for_delivery',
  order_delivered: 'order_delivered',
  order_cancelled: 'order_cancelled',
  refund_initiated: 'refund_initiated',
};

const STATUS_HINT: Record<string, string> = {
  queued: 'Waiting to send',
  sent: 'Sent, not yet on their phone',
  delivered: 'Delivered to their phone',
  read: 'Opened by the customer',
  failed: 'Not sent',
  skipped: 'Deliberately not sent',
};

function eventOf(n: OrderNotification): string {
  return n.payload?.event ?? TEMPLATE_TO_EVENT[n.template] ?? n.template;
}

function labelOf(n: OrderNotification): string {
  const event = eventOf(n);
  return EVENT_LABELS[event] ?? event.replace(/_/g, ' ');
}

/** The furthest point this message actually reached, which is what staff care about. */
function stampOf(n: OrderNotification): string {
  const at = n.readAt ?? n.deliveredAt ?? n.sentAt ?? n.createdAt;
  return keepMeridiem(new Date(at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }));
}

export default function OrderNotifications({
  orderId,
  optedOut,
  consent,
  onResend,
  busy,
}: {
  orderId: string | undefined;
  optedOut: boolean;
  /** consent (Keva-owned, see CONSENT.md): the WhatsApp choice made at checkout. */
  consent?: ConsentView | null;
  onResend: (event: string, label: string) => Promise<void>;
  busy: boolean;
}) {
  const { data, isLoading, error } = useOrderNotifications(orderId);
  const [event, setEvent] = useState('order_shipped');
  const notifications = data?.notifications ?? [];

  return (
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <h3 className="sec-title" style={{ marginTop: 0 }}>
        <MessageCircle className="sec-ico" size={18} aria-hidden="true" />
        WhatsApp updates
      </h3>

      {optedOut && (
        <p className="notif-note">
          This customer has opted out of WhatsApp updates. New messages will be skipped.
        </p>
      )}

      {consent && (
        <p className="muted" style={{ margin: '0 0 12px' }}>
          At checkout: confirmations {consent.updates ? 'ticked' : 'not ticked'} · {consent.code}
        </p>
      )}

      {isLoading && <p className="muted" style={{ margin: 0 }}>Loading messages...</p>}

      {error && (
        <p className="muted" style={{ margin: 0 }}>
          Could not load the message log. Refresh to try again.
        </p>
      )}

      {!isLoading && !error && notifications.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          No WhatsApp updates sent for this order yet. Confirmation and shipping messages go out
          automatically; use the picker below to send one by hand.
        </p>
      )}

      {notifications.length > 0 && (
        <ul className="notif-list">
          {notifications.map((n) => (
            <li key={n.id}>
              <div className="notif-row">
                <span className="notif-name">
                  {labelOf(n)}
                  <span className={`badge ${n.status}`} title={STATUS_HINT[n.status] ?? n.status}>
                    {n.status}
                  </span>
                </span>
                <button
                  className="btn btn-sm btn-ghost"
                  disabled={busy}
                  onClick={() => onResend(eventOf(n), labelOf(n))}
                >
                  Resend
                </button>
                <span className="notif-meta">
                  {stampOf(n)} to {n.recipient}
                </span>
                {n.status === 'failed' && (n.errorMessage || n.errorCode) && (
                  <span className="notif-error">{n.errorMessage ?? `Error ${n.errorCode}`}</span>
                )}
                {n.status === 'skipped' && n.errorMessage && (
                  <span className="notif-meta">{n.errorMessage}</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div
        className="notif-send"
        style={{ marginTop: notifications.length ? 16 : 14, paddingTop: 14, borderTop: '1px solid var(--line-soft)' }}
      >
        <div className="field">
          <label htmlFor="notif-event">Send an update</label>
          <select id="notif-event" value={event} onChange={(e) => setEvent(e.target.value)}>
            {Object.entries(EVENT_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <button
          className="btn"
          disabled={busy}
          onClick={() => onResend(event, EVENT_LABELS[event] ?? event)}
        >
          {busy ? 'Sending...' : 'Send'}
        </button>
      </div>
    </div>
  );
}
