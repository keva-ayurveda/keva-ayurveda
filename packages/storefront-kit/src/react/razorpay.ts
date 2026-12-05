/**
 * Razorpay Checkout helpers. Load the script once, open the modal, and resolve with what happened so
 * the page can decide what to show: paid, dismissed by the shopper, or failed at the gateway.
 */
const SCRIPT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

/* eslint-disable @typescript-eslint/no-explicit-any */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  return new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = SCRIPT_SRC;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

export interface RazorpayPaid {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

export type RazorpayOutcome =
  | { status: 'paid'; payment: RazorpayPaid }
  | { status: 'dismissed' }
  | { status: 'unavailable' };

/** A decline or gateway error. The modal stays open for a retry, so this does not end the flow. */
export interface RazorpayFailure {
  code?: string;
  description?: string;
  source?: string;
  step?: string;
  reason?: string;
}

export interface OpenRazorpayInput {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  description?: string;
  themeColor?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  /** Called on each failed attempt (card refused, UPI timeout). */
  onFailed?: (f: RazorpayFailure) => void;
}

/** Open the modal. The promise settles exactly once. Signature verification stays server-side (api.checkout.verify). */
export async function openRazorpay(input: OpenRazorpayInput): Promise<RazorpayOutcome> {
  if (!(await loadRazorpay())) return { status: 'unavailable' };
  return new Promise<RazorpayOutcome>((resolve) => {
    let settled = false;
    const done = (o: RazorpayOutcome) => {
      if (!settled) {
        settled = true;
        resolve(o);
      }
    };
    const rzp = new (window as any).Razorpay({
      key: input.keyId,
      order_id: input.orderId,
      amount: input.amount,
      currency: input.currency,
      name: input.name,
      description: input.description,
      prefill: input.prefill,
      theme: input.themeColor ? { color: input.themeColor } : undefined,
      handler: (r: RazorpayPaid) => done({ status: 'paid', payment: r }),
      modal: { ondismiss: () => done({ status: 'dismissed' }) },
    });
    // Declines never reach `handler` or `ondismiss`; the shopper can retry inside the modal.
    rzp.on('payment.failed', (r: any) => input.onFailed?.(r?.error ?? {}));
    rzp.open();
  });
}
