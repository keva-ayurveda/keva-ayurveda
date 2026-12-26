import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRight, ShoppingCart } from "lucide-react";
import { cn } from "@/lib/cn";

/** Nothing in the cart yet: say so kindly and point to the shop. */
export function EmptyCart({
  onNavigate,
  className,
  title = "Your cart is empty",
  children = "Browse Ayurvedic medicines, oils and everyday wellness essentials from Keva Ayurveda.",
}: {
  onNavigate?: () => void;
  className?: string;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-9 sm:py-12 text-center", className)}>
      <span className="grid size-16 place-items-center rounded-full bg-sage-100 text-gold-700">
        <ShoppingCart aria-hidden className="size-7" strokeWidth={1.5} />
      </span>
      <p className="mt-5 font-display text-xl font-medium text-forest-950">{title}</p>
      <p className="mt-2 max-w-xs text-sm leading-relaxed text-ink-soft">{children}</p>
      <Link
        href="/shop"
        onClick={onNavigate}
        className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-full bg-sage px-7 text-sm font-semibold text-forest-950 shadow-[0_10px_24px_-10px_rgb(60_140_70/0.55)] transition-[background-color,translate] duration-300 hover:-translate-y-0.5 hover:bg-mint"
      >
        Browse the shop
        <ArrowRight aria-hidden className="size-4" />
      </Link>
    </div>
  );
}
