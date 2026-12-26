"use client";

import { use, useEffect, useState } from "react";
import { browser } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, CircleAlert, LogOut, MapPin, Package } from "lucide-react";
import type { OrderSummary, SavedAddress } from "@store/storefront-kit";
import { useAuth } from "@store/storefront-kit/react";
import { track } from "@/lib/journey";
import { storeApi } from "@/lib/store";
import { LOGIN_PATH } from "@/lib/auth";
import { formatInr } from "@/components/store/cart/money";
import { formatWhen, orderPhase, PHASE_LABEL, PHASE_TONE } from "@/components/store/checkout/order-status";
import { cn } from "@/lib/cn";
import { MyWishlist } from "@/components/store/wishlist/my-wishlist";
import { MyAppointments } from "@/components/consultation/my-appointments"; // consultation (client module, see CONSULTATION.md)

type Load<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "error" };

/**
 * The signed-in customer's account: their orders (guest orders placed with the same verified phone
 * or email are attached by the API on first load), wishlist and saved addresses. Signed out, it sends them to
 * sign in and back here.
 */
export function AccountView() {
  use(browser("The account reads the session from this browser."));

  const router = useRouter();
  const { ready, signedIn, session, accessToken, signOut } = useAuth();
  const [orders, setOrders] = useState<Load<OrderSummary[]>>({ state: "loading" });
  const [addresses, setAddresses] = useState<Load<SavedAddress[]>>({ state: "loading" });
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (ready && !signedIn && !signingOut) router.replace(`${LOGIN_PATH}?next=/account`);
  }, [ready, signedIn, signingOut, router]);

  useEffect(() => {
    if (!accessToken) return;
    let alive = true;
    storeApi.orders
      .list(accessToken)
      .then((data) => alive && setOrders({ state: "ready", data }))
      .catch(() => alive && setOrders({ state: "error" }));
    storeApi.account
      .addresses(accessToken)
      .then((data) => alive && setAddresses({ state: "ready", data }))
      .catch(() => alive && setAddresses({ state: "error" }));
    return () => {
      alive = false;
    };
  }, [accessToken]);

  if (!ready || !session) return <AccountSkeleton />;

  const user = session.user;
  const name = (user.user_metadata?.full_name as string | undefined) ?? (user.user_metadata?.name as string | undefined);
  const phone = user.phone ? `+${user.phone.replace(/^\+/, "")}` : "";
  const identity = [user.email, phone].filter(Boolean).join(" · ");

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7">
        <div className="min-w-0">
          <p className="truncate font-display text-2xl text-forest-950">{name ? `Hello, ${name.split(" ")[0]}` : "Hello"}</p>
          {identity && <p className="mt-1 truncate text-sm text-ink-soft">{identity}</p>}
        </div>
        <button
          type="button"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            // Before the sign-out, so the event still belongs to this customer's journey.
            track("account_signed_out", {});
            await signOut();
            router.replace("/");
            router.refresh();
          }}
          className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-forest-900/20 px-5 text-sm font-semibold text-forest-950 transition-colors hover:bg-sage-100 disabled:cursor-wait disabled:opacity-70"
        >
          <LogOut aria-hidden className="size-4" />
          Sign out
        </button>
      </div>

      <section aria-labelledby="orders-title" className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7">
        <h2 id="orders-title" className="flex items-center gap-2 font-display text-xl text-forest-950">
          <Package aria-hidden className="size-5 text-gold-700" />
          Your orders
        </h2>
        {orders.state === "loading" && <ListSkeleton />}
        {orders.state === "error" && <LoadError what="your orders" />}
        {orders.state === "ready" &&
          (orders.data.length === 0 ? (
            <p className="mt-4 text-sm leading-relaxed text-ink-soft">
              No orders yet. Orders you place while signed in, or with this {phone ? "mobile number" : "email"} at checkout,
              show up here.{" "}
              <Link href="/shop" className="font-medium text-gold-700 underline-offset-4 hover:underline">
                Browse the shop
              </Link>
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-forest-900/10">
              {orders.data.map((o) => {
                const phase = orderPhase(o);
                return (
                  <li key={o.id}>
                    <Link
                      href={`/track?number=${encodeURIComponent(o.orderNumber)}`}
                      className="group -mx-3 flex items-center gap-4 rounded-2xl px-3 py-4 transition-colors hover:bg-sage-100/60"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold tracking-wide text-forest-950">{o.orderNumber}</p>
                        <p className="mt-0.5 text-sm text-ink-soft">{formatWhen(o.placedAt ?? o.createdAt)}</p>
                      </div>
                      <span className={cn("hidden rounded-full px-3 py-1 text-xs font-semibold sm:inline-block", PHASE_TONE[phase])}>
                        {PHASE_LABEL[phase]}
                      </span>
                      <span className="font-semibold tabular-nums text-forest-950">{formatInr(o.totalAmount)}</span>
                      <ChevronRight aria-hidden className="size-4 text-ink-soft transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
      </section>

      <MyWishlist accessToken={accessToken} />

      <MyAppointments accessToken={accessToken} />

      <section aria-labelledby="addresses-title" className="rounded-3xl border border-forest-900/10 bg-card/80 p-6 shadow-soft sm:p-7">
        <h2 id="addresses-title" className="flex items-center gap-2 font-display text-xl text-forest-950">
          <MapPin aria-hidden className="size-5 text-gold-700" />
          Saved addresses
        </h2>
        {addresses.state === "loading" && <ListSkeleton />}
        {addresses.state === "error" && <LoadError what="your addresses" />}
        {addresses.state === "ready" &&
          (addresses.data.length === 0 ? (
            <p className="mt-4 text-sm text-ink-soft">Addresses you use at checkout while signed in are saved here.</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2">
              {addresses.data.map((a) => (
                <li key={a.id} className="rounded-2xl border border-forest-900/10 bg-white/60 p-4 text-sm leading-relaxed break-words text-forest-900">
                  {a.name && <p className="font-semibold text-forest-950">{a.name}</p>}
                  <p>{[a.line1, a.line2].filter(Boolean).join(", ")}</p>
                  <p>
                    {a.city}, {a.state} {a.pincode}
                  </p>
                  {a.phone && <p className="mt-1 text-ink-soft tabular-nums">{a.phone}</p>}
                  {a.isDefault && (
                    <span className="mt-2 inline-block rounded-full bg-sage-100 px-2.5 py-0.5 text-xs font-semibold text-forest-900">
                      Default
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </section>
    </div>
  );
}

function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/25 bg-destructive/5 p-3.5 text-sm text-destructive">
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      We couldn’t load {what}. Refresh the page to try again.
    </p>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true" className="mt-4 space-y-3">
      <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
      <div className="h-14 animate-pulse rounded-2xl bg-cream motion-reduce:animate-none" />
    </div>
  );
}

export function AccountSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading your account" className="grid gap-6">
      <div className="h-24 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
      <div className="h-56 animate-pulse rounded-3xl bg-cream motion-reduce:animate-none" />
    </div>
  );
}
