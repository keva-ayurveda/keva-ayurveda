import type { CheckoutInput, CheckoutResult, PaymentMethod } from '@store/storefront-kit';
import { checkoutErrorInfo } from '@store/storefront-kit/react';
import { Platform } from 'react-native';
import RazorpayCheckout from 'react-native-razorpay';
import { api } from './api';
import { mapRazorpayError, mapRazorpaySuccess, type NativePaymentError, type NativePaymentOutcome } from './payment-outcome';

export type NativeOrderOutcome =
  /** COD placed, or payment captured. Clear the cart and show the order. */
  | { status: 'confirmed'; order: CheckoutResult }
  /** Shopper closed the sheet. An unpaid order exists; pressing Pay again reuses the same key. */
  | { status: 'dismissed'; order: CheckoutResult; message: string }
  | { status: 'error'; message: string; code: string; switchTo?: PaymentMethod; clearCart?: boolean };

export interface NativeOrderInput {
  checkout: CheckoutInput;
  cartToken: string;
  idempotencyKey: string;
  bearer: string;
  brandName: string;
  themeColor: string;
  prefill: { name?: string; email?: string; contact?: string };
}

async function openSheet(o: { keyId: string; orderId: string; amount: number; currency: string; name: string; description: string; themeColor: string; prefill: NativeOrderInput['prefill'] }): Promise<NativePaymentOutcome> {
  try {
    const data = await RazorpayCheckout.open({
      key: o.keyId,
      order_id: o.orderId,
      amount: o.amount,
      currency: o.currency,
      name: o.name,
      description: o.description,
      prefill: o.prefill,
      theme: { color: o.themeColor },
    });
    return mapRazorpaySuccess(data, o.orderId);
  } catch (err) {
    return mapRazorpayError(err as NativePaymentError, Platform.OS === 'android' ? 'android' : 'ios');
  }
}

/**
 * The app's version of storefront-kit's `placeOrder`: same API calls and copy, with the native
 * Razorpay sheet in place of the web script. Verification is optimistic; the webhook is the truth.
 */
export async function placeNativeOrder(i: NativeOrderInput): Promise<NativeOrderOutcome> {
  let result: CheckoutResult;
  try {
    result = await api.checkout.create(i.checkout, i.cartToken, i.idempotencyKey, i.bearer);
  } catch (err) {
    return { status: 'error', ...checkoutErrorInfo(err) };
  }

  const rz = result.razorpay;
  if (result.paymentMethod === 'cod' && !rz?.orderId) return { status: 'confirmed', order: result };

  if (!rz?.orderId || !rz.keyId) {
    return {
      status: 'error',
      code: 'gateway_order_missing',
      message:
        result.paymentMethod === 'cod'
          ? 'We can’t take the advance payment right now. You have not been charged. Please try again in a few minutes.'
          : 'Online payment isn’t working right now. You have not been charged. Please choose Cash on Delivery, or try again later.',
    };
  }

  const outcome = await openSheet({
    keyId: rz.keyId,
    orderId: rz.orderId,
    amount: rz.amount,
    currency: rz.currency,
    name: i.brandName,
    description: result.paymentMethod === 'cod' ? `COD advance for order ${result.orderNumber}` : `Order ${result.orderNumber}`,
    themeColor: i.themeColor,
    prefill: i.prefill,
  });

  if (outcome.status === 'dismissed') {
    return {
      status: 'dismissed',
      order: result,
      message:
        result.paymentMethod === 'cod'
          ? 'Your advance payment wasn’t completed, so your order isn’t confirmed yet. Tap the button below to try again.'
          : 'Your payment wasn’t completed, so your order hasn’t been placed. You have not been charged. Tap the button below to try again.',
    };
  }
  if (outcome.status === 'failed') return { status: 'error', code: 'payment_failed', message: outcome.message };

  if (outcome.signature) {
    try {
      await api.checkout.verify({
        orderId: result.orderId,
        razorpayOrderId: outcome.orderId,
        razorpayPaymentId: outcome.paymentId,
        razorpaySignature: outcome.signature,
      });
    } catch {
      // The webhook confirms it; the order screen polls while payment is pending.
    }
  }
  return { status: 'confirmed', order: result };
}
