import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { checkRupees, checkText, checkUrl, paiseFromRupees } from '@store/core';
import { useOrder, useOrderAction } from '../lib/queries';
import { api } from '../lib/api';
import { fieldAttrs, flagEl, unflag } from '../lib/field-attrs';
import { payBadge } from './Orders';
import { DetailSkeleton } from '../components/Skeleton';
import BackLink from '../components/BackLink';
import { deliveryBadge, statusLabel } from '../lib/status';
import { History, Package, Settings2, Truck, Undo2, UserRound, Wallet } from 'lucide-react';
import OrderNotifications from '../components/OrderNotifications';
import { BRAND_NAME } from '../lib/brand';
import { keepMeridiem } from '../components/inventory/format';

/* eslint-disable @typescript-eslint/no-explicit-any */

const inr = (p: number) => '₹' + Math.round(p / 100).toLocaleString('en-IN');
/** Paise as the rupees a money field shows: exact, a whole-rupee amount without ".00". */
const rupeesText = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, '');

/** Limits the API applies to a manual fulfilment and a refund (apps/api/src/routes/admin.ts). */
const CARRIER_MAX = 80;
const TRACKING_NUMBER_MAX = 120;
const REFUND_REASON_MAX = 200;

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"]/g, (c) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[c]};`);

/**
 * A carrier's packing-slip data (Delhivery returns data, not a PDF) has no fixed shape across account types, so render the known
 * header fields and fall back to a readable dump of the rest rather than dropping data.
 */
function labelHtml(waybill: string, data: Record<string, unknown>): string {
  const field = (k: string) => data[k];
  const rows = Object.entries(data)
    .filter(([, v]) => v !== null && v !== '' && typeof v !== 'object')
    .map(([k, v]) => `<tr><th>${esc(k.replace(/_/g, ' '))}</th><td>${esc(v)}</td></tr>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Label ${esc(waybill)}</title>
<style>
 body{font:13px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;color:#111}
 h1{font-size:20px;margin:0 0 4px} .awb{font:700 22px/1.2 monospace;letter-spacing:.08em;margin:0 0 16px}
 .box{border:2px solid #111;border-radius:6px;padding:16px;margin-bottom:16px}
 table{border-collapse:collapse;width:100%} th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}
 th{width:38%;text-transform:capitalize;color:#555;font-weight:600}
 @media print{ .noprint{display:none} }
</style></head><body>
 <div class="box">
  <h1>${esc(field('seller_name') ?? BRAND_NAME)}</h1>
  <p class="awb">AWB ${esc(waybill)}</p>
  <p><b>To:</b> ${esc(field('name'))}<br>${esc(field('address'))}<br>${esc(field('destination_city') ?? '')} — ${esc(field('pin'))}<br>${esc(field('phone'))}</p>
  <p><b>Order:</b> ${esc(field('order_id') ?? field('oid'))} · <b>Mode:</b> ${esc(field('pt'))} · <b>COD:</b> ${esc(field('cod_amount') ?? '0')}</p>
 </div>
 <table>${rows}</table>
 <p class="noprint"><button onclick="window.print()">Print</button></p>
</body></html>`;
}

/** api.ts throws `Error("409: {json}")` — pull the error code back out for a readable message. */
function errorCode(e: unknown): string | null {
  const match = /^\d+:\s*(\{.*\})$/s.exec(e instanceof Error ? e.message : String(e));
  if (!match?.[1]) return null;
  try {
    return (JSON.parse(match[1]) as { error?: string }).error ?? null;
  } catch {
    return null;
  }
}

/** The carrier's own reason from a 502 `carrier_booking_failed`, without the "Error: " prefixes. */
function bookingDetail(e: unknown): string {
  const match = /^\d+:\s*(\{.*\})$/s.exec(e instanceof Error ? e.message : String(e));
  try {
    const details = match?.[1] ? (JSON.parse(match[1]) as { details?: string }).details : undefined;
    return (details ?? String(e)).replace(/^(Error:\s*)+/, '');
  } catch {
    return String(e);
  }
}

/**
 * Why the API refuses to ship an order yet (409 from the fulfilment routes, and `fulfilmentHold`
 * on the order), as sentences. docs/store-operations.md §1 and §4.
 */
const HOLD_MESSAGES: Record<string, string> = {
  stock_shortfall:
    'Held: some units were not in stock when this order was paid (after its reservation had expired). Receive stock, then choose Reserve again, or cancel and refund the order.',
  prescription_pending: 'Held: its prescription has not been approved yet (Prescriptions page).',
  prescription_rejected: 'Held: its prescription was rejected. Cancel and refund the order.',
};

export default function OrderDetail() {
  const { id } = useParams();
  const { data: order, error: loadError } = useOrder(id);
  const orderAction = useOrderAction(id);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const [carrier, setCarrier] = useState('');

  // The shipment booked through a carrier API (manual entries have none), and that carrier's name.
  const trackable: string[] = order?.trackableCarriers ?? [];
  const apiShipment = (order?.fulfillments ?? []).find(
    (f: any) => f.trackingNumber && trackable.includes(f.carrier),
  );
  const shipmentCarrier: string = apiShipment?.carrier ?? 'The carrier';
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingUrl, setTrackingUrl] = useState('');
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const carrierRef = useRef<HTMLInputElement>(null);
  const trackingNumberRef = useRef<HTMLInputElement>(null);
  const trackingUrlRef = useRef<HTMLInputElement>(null);
  const refundAmountRef = useRef<HTMLInputElement>(null);
  const refundReasonRef = useRef<HTMLInputElement>(null);

  /** The manual fulfilment fields against the shared rules; false (and the first problem focused) when one fails. */
  function fulfilmentValid(): boolean {
    const checks: [HTMLInputElement | null, string | null][] = [
      [carrierRef.current, checkText(carrier, { required: true, max: CARRIER_MAX })],
      [trackingNumberRef.current, checkText(trackingNumber, { required: false, max: TRACKING_NUMBER_MAX })],
      [trackingUrlRef.current, checkUrl(trackingUrl)],
    ];
    const results = checks.map(([el, problem]) => flagEl(el, problem));
    const firstBad = checks.find((_, i) => !results[i])?.[0];
    firstBad?.focus();
    return results.every(Boolean);
  }

  /** The refund fields: 1 paisa up to the order total (the API refuses more), a reason of up to 200 characters. */
  function refundValid(totalAmount: number): boolean {
    const checks: [HTMLInputElement | null, string | null][] = [
      [refundAmountRef.current, checkRupees(refundAmount, { required: true, minPaise: 1, maxPaise: totalAmount })],
      [refundReasonRef.current, checkText(refundReason, { required: false, max: REFUND_REASON_MAX })],
    ];
    const results = checks.map(([el, problem]) => flagEl(el, problem));
    const firstBad = checks.find((_, i) => !results[i])?.[0];
    firstBad?.focus();
    return results.every(Boolean);
  }

  async function act(action: string, body: unknown, done: string) {
    setErr('');
    setOk('');
    try {
      await orderAction.mutateAsync({ action, body });
      setOk(done);
    } catch (e) {
      const code = errorCode(e);
      setErr((code && HOLD_MESSAGES[code]) || String(e));
    }
  }

  /** After restocking: reserve the units a late payment was short of, so the order can ship. */
  async function reserveShortfall() {
    setErr('');
    setOk('');
    try {
      const res = (await orderAction.mutateAsync({ action: 'stock-shortfall/reserve', body: {} })) as {
        reserved: number;
        short: number;
      };
      if (res.short === 0) setOk('Every unit is reserved again. The order can ship.');
      else if (res.reserved > 0) setOk(`${res.reserved} reserved again; ${res.short} still not in stock.`);
      else setErr(`Still not in stock: ${res.short} unit${res.short === 1 ? '' : 's'}. Receive stock first.`);
    } catch (e) {
      setErr(String(e));
    }
  }

  /**
   * The resend endpoint answers 422 with a reason when a send is refused rather than failing, so
   * surface that reason instead of a raw status code. "Skipped" is the common one and it is
   * always actionable: opted out, no phone, or blocked by the test-recipient allowlist.
   */
  async function resendNotification(event: string, label: string) {
    setErr('');
    setOk('');
    try {
      await orderAction.mutateAsync({ action: 'notifications/resend', body: { event } });
      setOk(`${label} sent on WhatsApp.`);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'skipped') {
        setErr(`${label} was not sent. The customer has opted out, has no usable phone number, or is outside the test-recipient allowlist. The WhatsApp updates card shows which.`);
      } else if (code === 'not_configured') {
        setErr('WhatsApp is not configured on this environment.');
      } else if (code === 'failed') {
        setErr(`WhatsApp rejected ${label}. Open the message log for the exact reason.`);
      } else {
        setErr(String(e));
      }
    }
  }

  async function bookShipment() {
    setErr('');
    setOk('');
    try {
      const res = (await orderAction.mutateAsync({ action: 'fulfillment/carrier', body: {} })) as {
        carrier: string;
        courierName?: string | null;
        notice?: string | null;
        waybill: string;
      };
      const via = res.courierName ? `${res.carrier} (${res.courierName})` : res.carrier;
      setOk(`Booked with ${via} · AWB ${res.waybill}${res.notice ? `. ${res.notice}` : ''}`);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'already_fulfilled') {
        setErr('This order already has a shipment — no second waybill was booked.');
      } else if (code === 'booking_in_progress') {
        setErr('A booking for this order is already in progress.');
      } else if (code === 'carrier_not_configured') {
        setErr('No shipping carrier is set up for this store. Ask your developer to add its credentials and pickup location.');
      } else if (code === 'carrier_booking_failed') {
        setErr(`The carrier refused the booking: ${bookingDetail(e)}`);
      } else {
        setErr((code && HOLD_MESSAGES[code]) || String(e));
      }
    }
  }

  async function cancelShipment() {
    setErr('');
    setOk('');
    try {
      const res = (await orderAction.mutateAsync({ action: 'fulfillment/cancel', body: {} })) as {
        waybill: string;
      };
      setOk(`Shipment ${res.waybill} cancelled — the order is unfulfilled again.`);
    } catch (e) {
      const code = errorCode(e);
      if (code === 'carrier_cancel_failed') {
        setErr(
          'The carrier would not cancel this waybill — it has most likely already been picked up. Handle it as an RTO instead.',
        );
      } else if (code === 'already_delivered') {
        setErr('This order is already delivered — process a return instead of a cancellation.');
      } else if (code === 'no_carrier_shipment') {
        setErr('This order has no carrier shipment to cancel.');
      } else {
        setErr(String(e));
      }
    }
  }

  /** Opens the carrier's PDF label, or renders its packing-slip data in a print-ready window. */
  async function printLabel() {
    setErr('');
    setOk('');
    // Opened before the request so the browser treats it as a direct response to the click.
    const w = window.open('', '_blank', 'width=820,height=980');
    if (!w) {
      setErr('Allow pop-ups to print the shipping label.');
      return;
    }
    try {
      const slip = await api.get<{ waybill: string; url?: string | null; data?: Record<string, unknown> }>(
        `/v1/admin/orders/${id}/label`,
      );
      if (slip.url) {
        w.location.href = slip.url;
        return;
      }
      w.document.write(labelHtml(slip.waybill, slip.data ?? {}));
      w.document.close();
      w.focus();
    } catch (e) {
      w.close();
      const code = errorCode(e);
      if (code === 'no_carrier_shipment') setErr('Book the shipment before printing a label.');
      else if (code === 'label_not_ready') setErr('The carrier has not generated this label yet — try again shortly.');
      else setErr(String(e));
    }
  }

  async function syncTracking() {
    setErr('');
    setOk('');
    try {
      const res = (await orderAction.mutateAsync({ action: 'tracking/sync', body: {} })) as {
        outcome: string;
        deliveryStatus?: string;
        carrierStatus?: string;
      };
      if (res.outcome === 'updated') {
        setOk(`${shipmentCarrier}: ${res.carrierStatus} → ${String(res.deliveryStatus).replace(/_/g, ' ')}`);
      } else if (res.outcome === 'unchanged') {
        setOk(`No change · ${shipmentCarrier} reports "${res.carrierStatus}"`);
      } else {
        setOk(`${shipmentCarrier} has no scan data for this waybill yet.`);
      }
    } catch (e) {
      const code = errorCode(e);
      if (code === 'no_carrier_shipment') {
        setErr('This order has no carrier shipment to track.');
      } else {
        setErr(String(e));
      }
    }
  }

  const busy = orderAction.isPending;

  if (!order) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">
            <BackLink to="/orders" label="Orders" />
            <h1>Order</h1>
          </div>
        </div>
        {loadError ? (
          <div className="err">{String(loadError)}</div>
        ) : (
          <DetailSkeleton />
        )}
      </>
    );
  }

  const addr = order.shippingAddress ?? {};
  const canFulfil = order.status === 'open' && order.fulfillmentStatus === 'unfulfilled';
  const canDeliver = order.status === 'open' && order.deliveryStatus !== 'delivered';
  const canCancel = order.status === 'open' && order.deliveryStatus === 'not_shipped';
  const canRefund =
    (order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded') &&
    order.paymentMethod === 'prepaid';
  // Only shipments booked through a configured carrier can be polled, cancelled or labelled —
  // manual carrier entries have no API behind them.
  const hasCarrierShipment = !!apiShipment;
  const bookingCarrier: string | null = order.shippingCarrier?.canBook ? order.shippingCarrier.name : null;
  const hold: { error: string; units: number } | null = order.fulfilmentHold ?? null;
  const shortUnits = (order.items ?? []).reduce((s: number, i: any) => s + (i.stockShortQty ?? 0), 0);

  return (
    <>
      <div className="topbar">
        <div className="topbar-title">
          <BackLink to="/orders" label="Orders" />
          <h1>
            {order.orderNumber}
            <span className={`badge ${payBadge(order.paymentStatus)}`}>
              {statusLabel(String(order.paymentStatus))}
            </span>
            <span className={`badge ${deliveryBadge(String(order.deliveryStatus))}`}>
              {statusLabel(String(order.deliveryStatus))}
            </span>
          </h1>
        </div>
      </div>

      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}
      {hold && order.status === 'open' && (
        <div className="dup-note" role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 320px' }}>
            {HOLD_MESSAGES[hold.error] ?? `Held: ${hold.error}`}
            {hold.error === 'stock_shortfall' && ` ${hold.units} unit${hold.units === 1 ? '' : 's'} short.`}
          </span>
          {shortUnits > 0 && (
            <button className="btn btn-sm" disabled={busy} onClick={reserveShortfall}>
              Reserve again
            </button>
          )}
        </div>
      )}

      <div className="detail-grid">
        <div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Package className="sec-ico" size={18} aria-hidden="true" />
              Items
            </h3>
            <table>
              <tbody>
                {order.items.map((i: any) => (
                  <tr key={i.id}>
                    <td>
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <div>
                          {i.productTitle}
                          <div className="muted">{i.variantTitle}</div>
                        </div>
                      </div>
                    </td>
                    <td className="num">
                      × {i.quantity}
                      {i.stockShortQty > 0 && <div className="stock-out">{i.stockShortQty} not in stock</div>}
                    </td>
                    <td className="num">{inr(i.totalAmount)}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <b>Total</b>
                    <div className="muted">
                      {order.discountAmount > 0 &&
                        `incl. −${inr(order.discountAmount)} discount · `}
                      {order.shippingAmount > 0
                        ? `${inr(order.shippingAmount)} shipping`
                        : 'free shipping'}
                    </div>
                  </td>
                  <td />
                  <td className="num">
                    <b>{inr(order.totalAmount)}</b>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <History className="sec-ico" size={18} aria-hidden="true" />
              Timeline
            </h3>
            <ul className="events">
              {order.events.map((e: any) => (
                <li key={e.id}>
                  <span className="muted">
                    {keepMeridiem(new Date(e.createdAt).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    }))}
                  </span>{' '}
                  — {e.message ?? e.type}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <UserRound className="sec-ico" size={18} aria-hidden="true" />
              Customer
            </h3>
            <p className="muted" style={{ margin: 0 }}>
              {addr.name}
              <br />
              {addr.line1}
              {addr.line2 ? `, ${addr.line2}` : ''}
              <br />
              {addr.city}, {addr.state} — {addr.pincode}
              <br />
              {order.phone} {order.email && <>· {order.email}</>}
            </p>
            <p style={{ marginBottom: 0 }}>
              {order.paymentMethod === 'cod' ? (
                <b>COD — collect {inr(order.codAmount)}</b>
              ) : (
                <b>Prepaid</b>
              )}
            </p>
          </div>

          <OrderNotifications
            orderId={id}
            optedOut={!!order.customerOptedOutOfWhatsapp}
            consent={order.consent ?? null}
            onResend={resendNotification}
            busy={orderAction.isPending}
          />

          {canFulfil && (
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Truck className="sec-ico" size={18} aria-hidden="true" />
              Fulfil
            </h3>
              {bookingCarrier && (
                <>
                  <button className="btn btn-primary" disabled={busy} onClick={bookShipment}>
                    Book shipment with {bookingCarrier}
                  </button>
                  <p className="muted" style={{ fontSize: 13, margin: '10px 0' }}>
                    or enter tracking manually
                  </p>
                </>
              )}
              <div className="field">
                <label>Carrier</label>
                <input
                  ref={carrierRef}
                  className="input"
                  maxLength={CARRIER_MAX}
                  autoComplete="off"
                  value={carrier}
                  onChange={(e) => {
                    unflag(e);
                    setCarrier(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label>Tracking number</label>
                <input
                  ref={trackingNumberRef}
                  className="input"
                  maxLength={TRACKING_NUMBER_MAX}
                  autoComplete="off"
                  spellCheck={false}
                  value={trackingNumber}
                  onChange={(e) => {
                    unflag(e);
                    setTrackingNumber(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label>Tracking URL (optional)</label>
                <input
                  ref={trackingUrlRef}
                  className="input"
                  {...fieldAttrs.url}
                  value={trackingUrl}
                  onChange={(e) => {
                    unflag(e);
                    setTrackingUrl(e.target.value);
                  }}
                  placeholder="https://…"
                />
              </div>
              <button
                className="btn"
                disabled={busy || !carrier.trim()}
                onClick={() => {
                  if (!fulfilmentValid()) return;
                  void act(
                    'fulfillment',
                    {
                      carrier: carrier.trim(),
                      trackingNumber: trackingNumber.trim() || null,
                      trackingUrl: trackingUrl.trim() || null,
                    },
                    'Marked as shipped',
                  );
                }}
              >
                Mark shipped
              </button>
            </div>
          )}

          {(order.returns ?? []).length > 0 && (
            <div className="card" style={{ padding: 20, marginBottom: 16 }}>
              <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Undo2 className="sec-ico" size={18} aria-hidden="true" />
              Returns
            </h3>
              {(order.returns as any[]).map((r) => (
                <p key={r.id} style={{ margin: '0 0 8px' }}>
                  <Link to={`/returns/${r.id}`}>
                    {String(r.status).replace(/_/g, ' ')} · {inr(r.refundAmount)}
                  </Link>
                  <span className="muted"> · {r.reason.replace(/_/g, ' ')}</span>
                </p>
              ))}
            </div>
          )}

          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 className="sec-title" style={{ marginTop: 0 }}>
              <Settings2 className="sec-ico" size={18} aria-hidden="true" />
              Actions
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {hasCarrierShipment && (
                <>
                  <button className="btn" disabled={busy} onClick={syncTracking}>
                    Refresh tracking
                  </button>
                  <button className="btn" disabled={busy} onClick={printLabel}>
                    Print label
                  </button>
                  {order.deliveryStatus !== 'delivered' && (
                    <button
                      className="btn btn-danger"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Cancel this ${shipmentCarrier} shipment? The waybill will be voided.`)) {
                          void cancelShipment();
                        }
                      }}
                    >
                      Cancel shipment
                    </button>
                  )}
                </>
              )}
              {canDeliver && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    act(
                      'deliver',
                      {},
                      order.paymentMethod === 'cod'
                        ? 'Delivered — COD collected'
                        : 'Marked delivered',
                    )
                  }
                >
                  Mark delivered{order.paymentMethod === 'cod' ? ' + collect COD' : ''}
                </button>
              )}
              {canCancel && (
                <button
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Cancel this order and restock inventory?')) {
                      void act('cancel', {}, 'Order cancelled & restocked');
                    }
                  }}
                >
                  Cancel order
                </button>
              )}
              {!hasCarrierShipment && !canDeliver && !canCancel && (
                <p className="muted" style={{ margin: 0 }}>
                  Nothing to do for an order in this state.
                </p>
              )}
            </div>
          </div>

          {canRefund && (
            <div className="card" style={{ padding: 20 }}>
              <h3 className="sec-title" style={{ marginTop: 0 }}>
                <Wallet className="sec-ico" size={18} aria-hidden="true" />
                Refund (owner/manager)
              </h3>
              <div className="row">
                <div className="field">
                  <label>Amount ₹</label>
                  <input
                    ref={refundAmountRef}
                    className="input"
                    {...fieldAttrs.rupees}
                    value={refundAmount}
                    onChange={(e) => {
                      unflag(e);
                      setRefundAmount(e.target.value);
                    }}
                    placeholder={rupeesText(order.totalAmount)}
                    aria-describedby="refund-amount-hint"
                  />
                  <span id="refund-amount-hint" className="field-hint">
                    Up to {inr(order.totalAmount)}, the order total.
                  </span>
                </div>
                <div className="field">
                  <label>Reason</label>
                  <input
                    ref={refundReasonRef}
                    className="input"
                    maxLength={REFUND_REASON_MAX}
                    value={refundReason}
                    onChange={(e) => {
                      unflag(e);
                      setRefundReason(e.target.value);
                    }}
                  />
                </div>
              </div>
              <button
                className="btn btn-danger"
                disabled={busy || !refundAmount.trim()}
                onClick={() => {
                  if (!refundValid(order.totalAmount)) return;
                  const amount = paiseFromRupees(refundAmount);
                  if (amount === null) return;
                  if (confirm(`Refund ₹${rupeesText(amount)}?`)) {
                    void act(
                      'refund',
                      {
                        amount,
                        reason: refundReason.trim() || undefined,
                      },
                      'Refund recorded',
                    );
                  }
                }}
              >
                Refund
              </button>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
