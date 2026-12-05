import type { TrackingResult } from "@store/storefront-kit";

/**
 * Turns the API's four status fields (order status, payment, fulfilment, delivery) into what a
 * shopper wants to know: where is it, and is anything wrong.
 */

export type OrderPhase =
  | "awaiting_payment"
  | "confirmed"
  | "shipped"
  | "out_for_delivery"
  | "delivered"
  | "cancelled"
  | "payment_failed"
  | "returned"
  | "delivery_failed";

/** The status fields orderPhase reads, so an account order summary works as well as a tracking result. */
type PhaseFields = Pick<TrackingResult, "status" | "paymentStatus" | "deliveryStatus" | "fulfillmentStatus">;

export function orderPhase(o: PhaseFields): OrderPhase {
  if (o.status === "cancelled" || o.paymentStatus === "voided") return "cancelled";
  if (o.paymentStatus === "failed") return "payment_failed";
  if (o.deliveryStatus === "rto") return "returned";
  if (o.deliveryStatus === "failed") return "delivery_failed";
  if (o.deliveryStatus === "delivered") return "delivered";
  if (o.deliveryStatus === "out_for_delivery") return "out_for_delivery";
  if (o.deliveryStatus === "in_transit" || o.fulfillmentStatus === "fulfilled" || o.fulfillmentStatus === "partially_fulfilled")
    return "shipped";
  // `pending` means a Razorpay leg is still outstanding: the full amount, or a COD advance.
  if (o.paymentStatus === "pending") return "awaiting_payment";
  return "confirmed";
}

export const PHASE_LABEL: Record<OrderPhase, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  shipped: "Shipped",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  payment_failed: "Payment failed",
  returned: "Returned to us",
  delivery_failed: "Delivery attempt failed",
};

export interface TimelineStep {
  key: string;
  label: string;
  at: string | null;
  done: boolean;
  current: boolean;
}

const RANK: Partial<Record<OrderPhase, number>> = {
  awaiting_payment: 0,
  confirmed: 1,
  shipped: 2,
  out_for_delivery: 3,
  delivered: 4,
};

/** The five happy-path steps, or null for an order that left the happy path (cancelled etc.). */
export function timeline(o: TrackingResult): TimelineStep[] | null {
  const phase = orderPhase(o);
  const rank = RANK[phase];
  if (rank === undefined) return null;
  const confirmedAt = o.events.find((e) => e.type === "payment_captured")?.createdAt ?? o.placedAt;
  const steps = [
    { key: "placed", label: "Order placed", at: o.createdAt },
    { key: "confirmed", label: "Confirmed", at: confirmedAt },
    { key: "shipped", label: "Shipped", at: o.fulfillment?.shippedAt ?? null },
    { key: "out", label: "Out for delivery", at: null },
    { key: "delivered", label: "Delivered", at: o.fulfillment?.deliveredAt ?? null },
  ];
  return steps.map((s, i) => ({
    ...s,
    at: i <= rank ? s.at : null,
    done: i <= rank,
    current: i === rank,
  }));
}

/** Events that are bookkeeping for staff, not news for the customer. */
const INTERNAL = new Set([
  "discount_applied",
  "discount_limit_exceeded",
  "reservation_expired",
  "reservation_restored",
  "stock_shortfall",
  "stock_shortfall_reduced",
  "stock_shortfall_resolved",
  "note",
]);

const EVENT_LABEL: Record<string, string> = {
  placed: "Order placed",
  payment_captured: "Payment received",
  fulfilled: "Handed to the courier",
  fulfillment_cancelled: "Shipment cancelled",
  delivered: "Delivered",
  cancelled: "Order cancelled",
  return_approved: "Return approved",
  return_rejected: "Return not approved",
  return_received: "Return received",
};

export function customerEvents(o: TrackingResult) {
  return o.events
    .filter((e) => !INTERNAL.has(e.type))
    .map((e) => ({
      at: e.createdAt,
      label: EVENT_LABEL[e.type] ?? e.message ?? e.type.replace(/_/g, " "),
    }))
    .reverse();
}

export function formatWhen(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });
}

/** Pill colours per phase (track page and account order list). */
export const PHASE_TONE: Record<OrderPhase, string> = {
  awaiting_payment: "bg-cream text-forest-900",
  confirmed: "bg-sage-100 text-forest-900",
  shipped: "bg-sage-100 text-forest-900",
  out_for_delivery: "bg-sage text-forest-950",
  delivered: "bg-forest-900 text-ivory",
  cancelled: "bg-destructive/10 text-destructive",
  payment_failed: "bg-destructive/10 text-destructive",
  returned: "bg-destructive/10 text-destructive",
  delivery_failed: "bg-destructive/10 text-destructive",
};
