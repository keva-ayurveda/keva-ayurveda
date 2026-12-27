import { ecommerce, type TrackedItem } from '@store/analytics';
import type { ApiError, CheckoutInput, StoreApi } from '../api';
import { inr } from '../money';
import type { CheckoutResult, PaymentMethod } from '../types';
import { openRazorpay } from './razorpay';

/** One key per checkout attempt, so a double-tap or retry can't create two orders. Keep it in state/ref. */
export const newIdempotencyKey = () => `chk_${Math.random().toString(36).slice(2)}_${Date.now()}`;

export interface CheckoutErrorInfo {
  message: string;
  /** The API error code, or `http_<status>` / `network_error`. */
  code: string;
  /** The page should switch the payment method to this and let the shopper retry. */
  switchTo?: PaymentMethod;
  /** The cart is spent; clear it. */
  clearCart?: boolean;
}

/** Turn a failed order-creation call into shopper-facing copy, preserving what the API actually said. */
export function checkoutErrorInfo(err: unknown): CheckoutErrorInfo {
  const e = err as Partial<ApiError>;
  const api = e?.body?.error as string | undefined;
  const code = api ?? (e?.status ? `http_${e.status}` : 'network_error');
  const m = (message: string, extra: Partial<CheckoutErrorInfo> = {}): CheckoutErrorInfo => ({ message, code, ...extra });

  if (e?.status === 409 && api === 'out_of_stock')
    return m('Some items in your cart just went out of stock. Please go back to your cart, remove them, and try again.');
  if (e?.status === 409 && api === 'cart already checked out')
    return m('An order was already placed with this cart. To order again, please add your items to the cart afresh.', { clearCart: true });
  if (api === 'cod_over_limit') return m('Cash on Delivery isn’t available for an order this large. Please choose “Pay online” instead.');
  if (api === 'cod_under_minimum')
    return m(`Cash on Delivery is available for orders of ${inr(e?.body?.minAmount ?? 20000)} or more. Add another item to your cart, or choose “Pay online”.`);
  if (api === 'pincode_not_serviceable') return m('Sorry, we can’t deliver to this PIN code yet. Please check the PIN code, or try a different address.');
  if (api === 'cod_unavailable' || api === 'cod_disabled')
    return m('Cash on Delivery isn’t available right now. Please choose “Pay online” to place your order.', { switchTo: 'prepaid' });
  if (api === 'cod_not_serviceable_at_pincode')
    return m('Cash on Delivery isn’t available for your PIN code. Please choose “Pay online” instead.', { switchTo: 'prepaid' });
  if (api === 'cod_temporarily_unavailable')
    return m('We couldn’t confirm Cash on Delivery for your PIN code just now. Please choose “Pay online”, or try again in a few minutes.', { switchTo: 'prepaid' });
  if (api === 'prepaid_unavailable') return m('Online payment isn’t working at the moment. Please choose Cash on Delivery, or try again in a little while.');
  if (api === 'below_minimum_order')
    return m(`Online payment needs an order of at least ${inr(e?.body?.minAmount ?? 100)}. Add another item to your cart, or choose Cash on Delivery.`);
  // "Try again" cannot help here: the gateway rejected the request itself and a retry sends the identical one.
  if (api === 'sign_in_required') return m('Please sign in to place your order.');
  if (api === 'payment_gateway_error')
    return m('We couldn’t start your payment. You have not been charged. Please choose Cash on Delivery for now, or contact us if this keeps happening.');
  if (e?.status === 404 || api === 'cart is empty') return m('Your cart is empty or has expired. Please add your items to the cart again.');
  if (e?.status === 429) return m('Too many attempts in a short time. Please wait a minute and try again.');
  if (!e?.status) return m('We couldn’t connect. Please check your internet connection and try again.');
  return m('Something went wrong while placing your order. You have not been charged. Please try again in a moment.');
}

export type PlaceOrderOutcome =
  /** Order placed (COD, or payment captured). Stash for the confirmation page, clear the cart, navigate. */
  | { status: 'confirmed'; order: CheckoutResult }
  /** Shopper closed the payment sheet. An unpaid order row exists; they can press the button again. */
  | { status: 'dismissed'; order: CheckoutResult; message: string }
  /** Nothing was charged; show `message`. */
  | { status: 'error'; message: string; code: string; switchTo?: PaymentMethod; clearCart?: boolean };

export interface PlaceOrderInput {
  api: StoreApi;
  checkout: CheckoutInput;
  cartToken: string;
  idempotencyKey: string;
  /** Signed-in customer's access token, if any. */
  bearer?: string;
  /** Shown in the payment sheet. */
  brandName: string;
  themeColor?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  /** For analytics only. */
  items: TrackedItem[];
  totalAmount?: number;
  discountCode?: string | null;
}

/**
 * Create the order, then take payment if the API asks for it (prepaid, or a COD advance). Every
 * funnel event (checkoutFailed, paymentInitiated/Succeeded/Failed) is raised here, once, so a
 * client's checkout page only renders state. Signature verification is optimistic UX; the Razorpay
 * webhook is the source of truth, and a verify failure still resolves 'confirmed' (the confirmation
 * page shows pending).
 */
export async function placeOrder(i: PlaceOrderInput): Promise<PlaceOrderOutcome> {
  const method = i.checkout.paymentMethod;
  let result: CheckoutResult;
  try {
    result = await i.api.checkout.create(i.checkout, i.cartToken, i.idempotencyKey, i.bearer);
  } catch (err) {
    const info = checkoutErrorInfo(err);
    ecommerce.checkoutFailed({ reason: info.code, paymentMethod: method, totalAmount: i.totalAmount, stage: 'create' });
    return { status: 'error', ...info };
  }

  const rz = result.razorpay;
  // COD with no advance configured is confirmed the moment it's placed: no gateway leg.
  if (result.paymentMethod === 'cod' && !rz?.orderId) return { status: 'confirmed', order: result };

  const fail = (reason: string, message: string): PlaceOrderOutcome => {
    ecommerce.checkoutFailed({ reason, paymentMethod: method, totalAmount: i.totalAmount, stage: 'payment' });
    return { status: 'error', message, code: reason };
  };

  if (!rz?.orderId || !rz.keyId) {
    return fail(
      'gateway_order_missing',
      method === 'cod'
        ? 'We can’t take the advance payment right now. You have not been charged. Please try again in a few minutes.'
        : 'Online payment isn’t working right now. You have not been charged. Please choose Cash on Delivery, or try again later.',
    );
  }

  ecommerce.paymentInitiated({
    orderNumber: result.orderNumber,
    paymentMethod: result.paymentMethod,
    // Order total, not rz.amount: a COD advance opens the gateway for the advance only.
    amount: i.totalAmount ?? rz.amount,
    items: i.items,
    discountCode: i.discountCode ?? null,
  });

  const outcome = await openRazorpay({
    keyId: rz.keyId,
    orderId: rz.orderId,
    amount: rz.amount,
    currency: rz.currency,
    name: i.brandName,
    description: result.paymentMethod === 'cod' ? `COD advance for order ${result.orderNumber}` : `Order ${result.orderNumber}`,
    themeColor: i.themeColor,
    prefill: i.prefill,
    onFailed: (f) =>
      ecommerce.paymentFailed({
        orderNumber: result.orderNumber,
        paymentMethod: result.paymentMethod,
        code: f.code,
        description: f.description,
        source: f.source,
        step: f.step,
        reason: f.reason,
      }),
  });

  if (outcome.status === 'unavailable') {
    return fail(
      'gateway_script_unavailable',
      method === 'cod'
        ? 'We can’t take the advance payment right now. You have not been charged. Please try again in a few minutes.'
        : 'Online payment isn’t working right now. You have not been charged. Please choose Cash on Delivery, or try again later.',
    );
  }

  if (outcome.status === 'dismissed') {
    ecommerce.checkoutFailed({ reason: 'payment_dismissed', paymentMethod: result.paymentMethod, totalAmount: i.totalAmount, stage: 'payment' });
    return {
      status: 'dismissed',
      order: result,
      message:
        result.paymentMethod === 'cod'
          ? 'Your advance payment wasn’t completed, so your order isn’t confirmed yet. Tap the button below to try again.'
          : 'Your payment wasn’t completed, so your order hasn’t been placed. You have not been charged. Tap the button below to try again.',
    };
  }

  ecommerce.paymentSucceeded({ orderNumber: result.orderNumber, paymentMethod: result.paymentMethod });
  try {
    await i.api.checkout.verify({
      orderId: result.orderId,
      razorpayOrderId: outcome.payment.razorpay_order_id,
      razorpayPaymentId: outcome.payment.razorpay_payment_id,
      razorpaySignature: outcome.payment.razorpay_signature,
    });
  } catch {
    // The webhook will confirm. Recorded because if it fires often every prepaid customer lands on "pending".
    ecommerce.checkoutFailed({ reason: 'verify_call_failed', paymentMethod: result.paymentMethod, totalAmount: i.totalAmount, stage: 'payment' });
  }
  return { status: 'confirmed', order: result };
}
