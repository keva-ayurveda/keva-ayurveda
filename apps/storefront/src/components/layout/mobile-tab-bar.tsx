"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarCheck, CircleUserRound, Phone, ShoppingCart, UserRound } from "lucide-react";
import { useAuth, useCart } from "@store/storefront-kit/react";
import { useChat } from "@/components/chat/chat-provider";
import { chatbot } from "@/content/chatbot";
import { ctaHref, site, tel } from "@/content/site";
import { LOGIN_PATH } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { STORE_ENABLED } from "@/lib/store";

/*
 * Bottom tab bar on phones and tablets: Call, Book (the booking assistant), Cart and Account. It replaces
 * the floating call / chat buttons and the header's cart and profile icons below desktop width. Carries
 * data-floating-action, so pages with their own bottom bar (cart, checkout, sign-in) hide it like before.
 * Without the shop, only Call and Book show.
 */

const TAB =
  "relative flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none text-forest-900/75 transition-colors active:bg-sage-100/70";
const ON = "text-forest-950";

export function MobileTabBar() {
  return (
    <>
      {/* keeps the end of the page (footer) clear of the fixed bar; hidden with it where the bar is hidden */}
      <div
        aria-hidden
        data-floating-action
        className="h-[calc(3.5rem+env(safe-area-inset-bottom))] lg:hidden"
      />
      <nav
        aria-label="Quick actions"
        data-floating-action
        className="fixed inset-x-0 bottom-0 z-40 border-t border-forest-900/10 bg-ivory/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_-18px_rgb(13_31_23/0.35)] backdrop-blur-xl lg:hidden"
      >
        <ul className="mx-auto flex max-w-xl">
          <li className="flex flex-1">
            <a
              href={tel(site.phone.consult)}
              data-analytics-placement="tab-bar"
              className={TAB}
            >
              <span className="grid size-6 place-items-center">
                <Phone aria-hidden className="size-5" strokeWidth={1.7} />
              </span>
              Call
            </a>
          </li>
          <li className="flex flex-1">
            <BookTab />
          </li>
          {STORE_ENABLED && (
            <>
              <li className="flex flex-1">
                <CartTab />
              </li>
              <li className="flex flex-1">
                <AccountTab />
              </li>
            </>
          )}
        </ul>
      </nav>
    </>
  );
}

/** Opens the booking assistant; a WhatsApp link while the chat is switched off or the API can't be reached. */
function BookTab() {
  const { enabled, isOpen, open, close } = useChat();
  const body = (
    <>
      <span className="grid size-6 place-items-center">
        <CalendarCheck aria-hidden className="size-5" strokeWidth={1.7} />
      </span>
      Book
    </>
  );
  if (!enabled) {
    return (
      <a
        href={ctaHref}
        data-chat
        data-analytics-placement="tab-bar"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Book an appointment with Keva Ayurveda on WhatsApp"
        className={TAB}
      >
        {body}
      </a>
    );
  }
  return (
    <button
      type="button"
      data-chat-launcher
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      aria-label={chatbot.launcher.label}
      onClick={isOpen ? close : open}
      className={cn(TAB, isOpen && ON)}
    >
      {body}
    </button>
  );
}

function CartTab() {
  const { count, openCart, open } = useCart();
  return (
    <button
      type="button"
      onClick={openCart}
      aria-label={
        count === 0
          ? "Cart, empty"
          : `Cart, ${count} ${count === 1 ? "item" : "items"}`
      }
      aria-haspopup="dialog"
      aria-expanded={open}
      className={cn(TAB, open && ON)}
    >
      <span className="relative grid size-6 place-items-center">
        <ShoppingCart aria-hidden className="size-5" strokeWidth={1.7} />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute -right-2 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-forest-900 px-1 text-[10px] font-semibold tabular-nums leading-none text-ivory ring-2 ring-ivory"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </span>
      Cart
    </button>
  );
}

function AccountTab() {
  const { ready, signedIn } = useAuth();
  const pathname = usePathname();
  const inAccount = ready && signedIn;
  const here = pathname.startsWith("/account");
  const Icon = inAccount ? CircleUserRound : UserRound;
  return (
    <Link
      href={inAccount ? "/account" : LOGIN_PATH}
      aria-current={here ? "page" : undefined}
      className={cn(TAB, here && ON)}
    >
      <span className="grid size-6 place-items-center">
        <Icon aria-hidden className="size-5" strokeWidth={1.7} />
      </span>
      {inAccount ? "Account" : "Sign in"}
    </Link>
  );
}
