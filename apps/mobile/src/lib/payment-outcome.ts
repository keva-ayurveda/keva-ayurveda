/**
 * Turn what the native Razorpay sheet returns into one of three outcomes. Pure, so it is tested
 * under `tsx --test`. The SDKs number "cancelled" differently: iOS uses 2, Android uses 0
 * (Checkout.PAYMENT_CANCELED). Either way the description says so too.
 */

export interface NativePaymentSuccess {
  razorpay_payment_id: string;
  razorpay_order_id?: string;
  razorpay_signature?: string;
}

export interface NativePaymentError {
  code?: number;
  description?: string;
  reason?: string;
}

export type NativePaymentOutcome =
  | { status: 'paid'; paymentId: string; orderId: string; signature: string }
  | { status: 'dismissed' }
  | { status: 'failed'; message: string };

const CANCEL_CODE: Record<'ios' | 'android', number> = { ios: 2, android: 0 };

/** The SDK sometimes nests a JSON error inside `description`. */
function readableDescription(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { error?: { description?: string }; description?: string };
    return parsed.error?.description ?? parsed.description ?? null;
  } catch {
    return raw;
  }
}

export function mapRazorpaySuccess(data: NativePaymentSuccess, fallbackOrderId: string): NativePaymentOutcome {
  if (!data?.razorpay_payment_id || !data.razorpay_signature) {
    // Paid, but the SDK didn't hand back a signature: the webhook will still confirm the order.
    return { status: 'paid', paymentId: data?.razorpay_payment_id ?? '', orderId: data?.razorpay_order_id ?? fallbackOrderId, signature: '' };
  }
  return {
    status: 'paid',
    paymentId: data.razorpay_payment_id,
    orderId: data.razorpay_order_id ?? fallbackOrderId,
    signature: data.razorpay_signature,
  };
}

export function mapRazorpayError(err: NativePaymentError | null | undefined, platform: 'ios' | 'android'): NativePaymentOutcome {
  const description = readableDescription(err?.description);
  const cancelled = err?.code === CANCEL_CODE[platform] || /cancel/i.test(`${description ?? ''} ${err?.reason ?? ''}`);
  if (cancelled) return { status: 'dismissed' };
  return {
    status: 'failed',
    message: description
      ? `Payment didn’t go through: ${description} You have not been charged.`
      : 'Payment didn’t go through. You have not been charged. Please try again.',
  };
}
