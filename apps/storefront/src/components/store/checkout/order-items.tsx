import { formatInr } from "@/components/store/cart/money";
import { ProductThumb } from "@/components/store/cart/product-thumb";

export interface OrderItemRow {
  key: string;
  title: string;
  variant: string | null;
  quantity: number;
  total: number;
  image: string | null;
}

/** The lines of a placed order (from the checkout hand-off or the tracking lookup). */
export function OrderItems({ items }: { items: OrderItemRow[] }) {
  return (
    <ul className="divide-y divide-forest-900/10" aria-label="Items in this order">
      {items.map((i) => (
        <li key={i.key} className="flex items-center gap-4 py-3.5">
          <ProductThumb path={i.image} alt="" className="size-14" sizes="56px" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-sm font-medium leading-snug text-forest-950">{i.title}</p>
            <p className="mt-0.5 text-xs text-ink-soft">
              {i.variant ? `${i.variant} · ` : ""}Qty {i.quantity}
            </p>
          </div>
          <p className="shrink-0 text-sm font-medium tabular-nums text-forest-950">{formatInr(i.total)}</p>
        </li>
      ))}
    </ul>
  );
}
