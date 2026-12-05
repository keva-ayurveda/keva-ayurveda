"use client";

import type { ReactNode } from "react";
import { Banknote, Smartphone } from "lucide-react";
import type { PaymentMethod } from "@store/storefront-kit";
import { cn } from "@/lib/cn";
import { formatInr } from "@/components/store/cart/money";
import type { Quote } from "@/components/store/cart/use-quote";
import { codAdvance } from "./order-totals";
import type { PinCheck } from "./use-serviceability";

export interface MethodAvailability {
  prepaid: { ok: boolean; reason?: string };
  /** `offered: false` when the store has COD switched off (feature flag): the option isn't shown at all. */
  cod: { ok: boolean; reason?: string; offered: boolean };
}

/**
 * Which payment methods can be offered, by the same rules the API enforces at checkout, so the
 * shopper is told before pressing Pay rather than after. The API still has the final word.
 */
export function methodAvailability(prepaid: Quote | null, cod: Quote | null, pin: PinCheck): MethodAvailability {
  const out: MethodAvailability = { prepaid: { ok: true }, cod: { ok: true, offered: true } };
  const service = pin.state === "done" ? pin.result : null;

  if (prepaid && !prepaid.razorpayAvailable) {
    out.prepaid = { ok: false, reason: "Online payment isn’t available right now." };
  } else if (service && service.serviceable && !service.prepaid) {
    out.prepaid = { ok: false, reason: "Not available for this PIN code." };
  }

  // Whether the store offers COD at all is store-wide, so either quote can say so (no flash of a
  // COD option that then disappears while the COD quote is still loading).
  const config = (cod ?? prepaid)?.totals.config;
  if (config && !config.codEnabled) {
    out.cod = { ok: false, offered: false, reason: "Cash on Delivery isn’t offered." };
    return out;
  }
  const t = cod?.totals;
  if (!t) return out;
  if (codAdvance(t) > 0 && cod && !cod.razorpayAvailable)
    out.cod = { ok: false, offered: true, reason: "Not available right now." };
  else if (service && service.serviceable && !service.cod)
    out.cod = {
      ok: false,
      offered: true,
      reason:
        service.source === "fallback"
          ? "We can’t confirm it for this PIN code right now. Please pay online, or try again shortly."
          : "Not available for this PIN code.",
    };
  else if (t.totalAmount > t.config.codMaxAmount)
    out.cod = { ok: false, offered: true, reason: `Available for orders up to ${formatInr(t.config.codMaxAmount)}.` };
  else if (t.totalAmount < t.config.codMinAmount)
    out.cod = { ok: false, offered: true, reason: `Available for orders of ${formatInr(t.config.codMinAmount)} or more.` };
  return out;
}

function Option({
  value,
  checked,
  disabled,
  onSelect,
  icon,
  title,
  badge,
  children,
}: {
  value: PaymentMethod;
  checked: boolean;
  disabled: boolean;
  onSelect: (m: PaymentMethod) => void;
  icon: ReactNode;
  title: string;
  badge?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer gap-4 rounded-2xl border bg-white/70 p-4 transition-[border-color,background-color,box-shadow] sm:p-5",
        "has-focus-visible:ring-3 has-focus-visible:ring-gold-500/40",
        checked ? "border-gold-500 bg-sage-100/60 shadow-soft" : "border-forest-900/15 hover:border-forest-900/30",
        disabled && "cursor-not-allowed opacity-60 hover:border-forest-900/15",
      )}
    >
      <input
        type="radio"
        name="payment-method"
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={() => onSelect(value)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors",
          checked ? "border-gold-700" : "border-forest-900/30",
        )}
      >
        <span className={cn("size-2.5 rounded-full bg-gold-700 transition-transform", checked ? "scale-100" : "scale-0")} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-display text-base font-medium text-forest-950">{title}</span>
          {badge && (
            <span className="rounded-full bg-forest-900 px-2.5 py-0.5 text-xs font-semibold text-ivory">{badge}</span>
          )}
        </span>
        <span className="mt-1 block text-sm leading-relaxed text-ink-soft">{children}</span>
      </span>
      <span aria-hidden className="hidden text-gold-700 sm:block">
        {icon}
      </span>
    </label>
  );
}

/** Pay online (Razorpay) or Cash on Delivery, as native radios in a fieldset. */
export function PaymentOptions({
  method,
  onChange,
  prepaid,
  cod,
  availability,
}: {
  method: PaymentMethod;
  onChange: (m: PaymentMethod) => void;
  prepaid: Quote | null;
  cod: Quote | null;
  availability: MethodAvailability;
}) {
  const codOffered = availability.cod.offered;
  const saving = codOffered && prepaid && cod ? cod.totals.totalAmount - prepaid.totals.totalAmount : 0;
  const advance = cod ? codAdvance(cod.totals) : 0;

  return (
    <fieldset>
      <legend className="sr-only">Payment method</legend>
      <div className="grid gap-3">
        <Option
          value="prepaid"
          checked={method === "prepaid"}
          disabled={!availability.prepaid.ok}
          onSelect={onChange}
          icon={<Smartphone className="size-6" strokeWidth={1.5} />}
          title="Pay online"
          badge={availability.prepaid.ok && saving > 0 ? `Save ${formatInr(saving)}` : undefined}
        >
          {availability.prepaid.ok
            ? "UPI, cards, netbanking and wallets, secured by Razorpay."
            : availability.prepaid.reason}
        </Option>
        {codOffered && (
          <Option
            value="cod"
            checked={method === "cod"}
            disabled={!availability.cod.ok}
            onSelect={onChange}
            icon={<Banknote className="size-6" strokeWidth={1.5} />}
            title="Cash on Delivery"
          >
            {!availability.cod.ok
              ? availability.cod.reason
              : advance > 0 && cod
                ? `Pay ${formatInr(advance)} online now to confirm the order, and ${formatInr(cod.totals.totalAmount - advance)} in cash when it arrives.`
                : "Pay in cash when your order arrives."}
          </Option>
        )}
      </div>
    </fieldset>
  );
}
