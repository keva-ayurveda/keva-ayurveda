import type { TimelineStep } from '../../ui/Timeline';

/** The order fields the status helpers read (a subset of `GET /v1/orders/:id`). */
export interface OrderStatusFields {
  status: string;
  paymentMethod: 'prepaid' | 'cod';
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  placedAt: string | null;
  createdAt: string;
  prescriptionId?: string | null;
  fulfillments?: { carrier: string | null; shippedAt: string | null; deliveredAt: string | null }[];
}

const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : null;

/** Paid, or COD (confirmed without an online payment). */
export function isConfirmed(o: OrderStatusFields): boolean {
  return ['paid', 'partially_refunded', 'cod_pending'].includes(o.paymentStatus) || (o.paymentMethod === 'cod' && o.paymentStatus !== 'failed');
}

export function statusLabel(o: OrderStatusFields): string {
  if (o.status === 'cancelled') return 'Cancelled';
  if (o.paymentStatus === 'refunded') return 'Refunded';
  if (o.deliveryStatus === 'delivered') return 'Delivered';
  if (o.deliveryStatus === 'out_for_delivery') return 'Out for delivery';
  if (o.deliveryStatus === 'in_transit') return 'Shipped';
  if (o.deliveryStatus === 'rto') return 'Returning to us';
  if (!isConfirmed(o)) return o.paymentStatus === 'failed' ? 'Payment failed' : 'Payment pending';
  return o.paymentMethod === 'cod' ? 'Confirmed · Cash on delivery' : 'Confirmed';
}

/** Tracking timeline for the order screen (design 22). */
export function orderSteps(o: OrderStatusFields): TimelineStep[] {
  const f = o.fulfillments?.[0];
  const confirmed = isConfirmed(o);
  const shipped = ['in_transit', 'out_for_delivery', 'delivered'].includes(o.deliveryStatus) || !!f?.shippedAt;
  const delivered = o.deliveryStatus === 'delivered';
  const packed = shipped || o.fulfillmentStatus === 'fulfilled' || o.fulfillmentStatus === 'partially_fulfilled';

  const steps: { title: string; detail?: string | null; done: boolean }[] = [
    confirmed
      ? { title: 'Order confirmed', detail: when(o.placedAt ?? o.createdAt), done: true }
      : { title: 'Waiting for payment', detail: 'We’ll confirm as soon as the payment lands.', done: false },
  ];
  if (o.prescriptionId) steps.push({ title: 'Pharmacist review', detail: 'Your prescription is checked before packing', done: packed });
  steps.push({ title: 'Packed at Keva pharmacy', detail: null, done: packed });
  steps.push({ title: f?.carrier ? `Shipped · ${f.carrier}` : 'Shipped', detail: shipped ? when(f?.shippedAt) ?? 'Tracking link on WhatsApp' : 'Tracking link arrives on WhatsApp', done: delivered });
  steps.push({ title: 'Delivered', detail: when(f?.deliveredAt), done: delivered });

  // The first step not done is the current one. "Shipped" is current while in transit.
  let currentSet = false;
  return steps.map((s, i) => {
    if (i === 0 && !confirmed) {
      currentSet = true;
      return { title: s.title, detail: s.detail, state: 'current' as const };
    }
    if (s.title.startsWith('Shipped') && shipped && !delivered) {
      currentSet = true;
      return { title: s.title, detail: s.detail, state: 'current' as const };
    }
    if (s.done || (i === 0 && confirmed)) return { title: s.title, detail: s.detail, state: 'done' as const };
    if (!currentSet && confirmed && o.status !== 'cancelled') {
      currentSet = true;
      return { title: s.title, detail: s.detail, state: 'current' as const };
    }
    return { title: s.title, detail: s.detail, state: 'todo' as const };
  });
}
