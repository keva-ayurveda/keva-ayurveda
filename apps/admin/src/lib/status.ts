/**
 * A status code as words for a badge or a cell: `cod_pending` → "COD pending",
 * `partially_refunded` → "partially refunded". Badges capitalise the first letter themselves.
 */
export function statusLabel(code: string): string {
  return code.replace(/_/g, ' ').replace(/\bcod\b/gi, 'COD');
}

/** Badge class for an order's delivery status: waiting (neutral), moving (info), done, or failed. */
export function deliveryBadge(status: string): string {
  if (status === 'delivered') return 'active';
  if (status === 'rto' || status === 'failed') return 'failed';
  if (status === 'not_shipped') return 'archived';
  return 'delivered';
}

/**
 * WhatsApp order event -> what staff calls it. Drives the order's message log, its send picker
 * and Settings → WhatsApp order updates.
 */
export const EVENT_LABELS: Record<string, string> = {
  order_confirmed: 'Order confirmed',
  cod_confirm: 'COD confirmation',
  order_shipped: 'Shipped',
  out_for_delivery: 'Out for delivery',
  order_delivered: 'Delivered',
  order_cancelled: 'Cancelled',
  refund_initiated: 'Refund initiated',
};
