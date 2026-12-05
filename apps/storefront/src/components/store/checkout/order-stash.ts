import type { PaymentMethod } from "@store/storefront-kit";
import type { TrackedItem } from "@store/analytics";

/**
 * What the confirmation page needs about an order that was just placed, handed over in
 * sessionStorage because the cart is cleared before the redirect.
 *
 * The contact detail travels here rather than in the URL, so an email or phone number never ends
 * up in browser history, analytics page views or a referrer. sessionStorage is per tab: a refresh
 * keeps it, a new device does not, and the confirmation page then asks for the contact instead.
 */
export interface StashedOrder {
  orderNumber: string;
  /** Email used at checkout: the `/v1/track` lookup key. */
  email: string;
  phone: string;
  name: string;
  paymentMethod: PaymentMethod;
  totalAmount: number;
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  taxInclusive: boolean;
  discounts: { title: string; code: string | null; amount: number }[];
  /** COD only: paid online to confirm; the rest is collected in cash. */
  advanceAmount: number;
  lines: {
    id: string;
    title: string;
    variant: string | null;
    quantity: number;
    lineTotal: number;
    imagePath: string | null;
  }[];
  address: { line1: string; line2: string | null; city: string; state: string; pincode: string };
  /** For the purchase event, fired once from the confirmation page. */
  analytics: { items: TrackedItem[]; discountCode: string | null };
  /** Set once the purchase event has been sent, so a refresh doesn't count the order twice. */
  reported?: boolean;
}

const key = (orderNumber: string) => `keva_order_${orderNumber}`;

export function stashOrder(order: StashedOrder) {
  try {
    sessionStorage.setItem(key(order.orderNumber), JSON.stringify(order));
  } catch {
    /* Private mode or a full quota: the order is placed; the page will ask for the contact. */
  }
}

export function readStashedOrder(orderNumber: string): StashedOrder | null {
  try {
    const raw = sessionStorage.getItem(key(orderNumber));
    return raw ? (JSON.parse(raw) as StashedOrder) : null;
  } catch {
    return null;
  }
}

/** Mark the purchase as reported. Returns false when it already was (or nothing is stashed). */
export function claimPurchaseReport(orderNumber: string): StashedOrder | null {
  const order = readStashedOrder(orderNumber);
  if (!order || order.reported) return null;
  stashOrder({ ...order, reported: true });
  return order;
}
