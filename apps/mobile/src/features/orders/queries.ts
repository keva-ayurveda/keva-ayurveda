import type { OrderSummary } from '@store/storefront-kit';
import { useAuth } from '@store/storefront-kit/react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { OrderStatusFields } from './status';

export interface OrderItem {
  id: string;
  productTitle: string;
  variantTitle: string | null;
  quantity: number;
  unitPriceAmount: number;
  totalAmount: number;
  imageUrl: string | null;
}

export interface OrderAddress {
  name?: string;
  phone?: string;
  line1?: string;
  line2?: string | null;
  city?: string;
  state?: string;
  pincode?: string;
}

/** `GET /v1/orders/:id` (the API's serializeOrder). */
export interface OrderDetail extends OrderStatusFields {
  id: string;
  orderNumber: string;
  email: string | null;
  phone: string | null;
  subtotalAmount: number;
  discountAmount: number;
  shippingAmount: number;
  taxAmount: number;
  totalAmount: number;
  codAmount: number;
  shippingAddress: OrderAddress | null;
  items: OrderItem[];
  fulfillments: { carrier: string | null; trackingNumber: string | null; trackingUrl: string | null; shippedAt: string | null; deliveredAt: string | null }[];
}

export const orderKeys = {
  list: ['orders'] as const,
  detail: (id: string) => ['order', id] as const,
};

export function useOrders() {
  const { accessToken } = useAuth();
  return useQuery({ queryKey: orderKeys.list, queryFn: () => api.orders.list(accessToken!) as Promise<OrderSummary[]>, enabled: !!accessToken });
}

/** One order; polls every 5 s while a just-placed prepaid order is still waiting for the payment webhook. */
export function useOrder(id: string) {
  const { accessToken } = useAuth();
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: () => api.orders.get(id, accessToken!) as Promise<OrderDetail>,
    enabled: !!accessToken && !!id,
    refetchInterval: (q) => {
      const o = q.state.data;
      return o && o.paymentMethod === 'prepaid' && o.paymentStatus === 'pending' && o.status !== 'cancelled' ? 5000 : false;
    },
  });
}
