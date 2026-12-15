"use client";

import Link from "next/link";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { CalendarCheck, CircleUserRound, House, Phone, ShoppingCart, UserRound } from "lucide-react";
import { useAuth, useCart } from "@store/storefront-kit/react";
import { useChat } from "@/components/chat/chat-provider";
import { useBooking } from "@/components/layout/booking-popup";
import { chatbot } from "@/content/chatbot";
import { ctaHref, site, tel } from "@/content/site";
import { LOGIN_PATH } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { STORE_ENABLED } from "@/lib/store";

/*
 * Bottom tab bar on phones and tablets: Home, Call, Book (the booking assistant), Cart and Account. It replaces
 * the floating call / chat buttons and the header's cart and profile icons below desktop width. Carries
 * data-floating-action, so pages with their own bottom bar (cart, checkout, sign-in) hide it like before.
 * Without the shop, only Home, Call and Book show. While the booking assistant or the booking form is open, the bar
 * slides down out of view so that sheet can rise from the bottom edge of the screen.
 */

const TAB =
  "group/tab relative flex min-h-14 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-[11px] font-medium leading-none text-forest-900/75 transition-colors outline-none focus-visible:bg-sage-100/50 focus-visible:text-forest-950";
/** The current tab: bold dark label, plus a sage pill behind its icon (see TabIcon). */
const ON = "font-semibold text-forest-950";

/** Icon slot of a tab. `on` fills it with the sage pill that marks the current tab; a press flashes it. */
function TabIcon({ on, children }: { on?: boolean; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "relative grid h-7 w-12 place-items-center rounded-full transition-colors duration-200 group-active/tab:bg-sage-100",
        on && "bg-sage-100 text-forest-950",
      )}
    >
      {children}
    </span>
  );
}

export function MobileTabBar() {
  const chatOpen = useChat().isOpen;
  const bookingOpen = useBooking().isOpen;
  const sheetOpen = chatOpen || bookingOpen;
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
        aria-hidden={sheetOpen || undefined}
        inert={sheetOpen}
        className={cn(
          "fixed inset-x-0 bottom-0 z-40 border-t border-forest-900/10 bg-ivory pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_30px_-18px_rgb(13_31_23/0.35)] lg:hidden",
          "transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:duration-0",
          sheetOpen && "translate-y-full shadow-none",
        )}
      >
        <ul className="mx-auto flex max-w-xl">
          <li className="flex flex-1">
            <Suspense fallback={<HomeTabLink here={false} />}>
              <HomeTab />
            </Suspense>
          </li>
          <li className="flex flex-1">
            <a
              href={tel(site.phone.consult)}
              data-analytics-placement="tab-bar"
              className={TAB}
            >
              <TabIcon>
                <Phone aria-hidden className="size-5" strokeWidth={1.7} />
              </TabIcon>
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
                {/* the current-page check reads the URL, which a prerendered page only has at runtime */}
                <Suspense fallback={<AccountTabLink here={false} />}>
                  <AccountTab />
                </Suspense>
              </li>
            </>
          )}
        </ul>
      </nav>
    </>
  );
}

/** Reads the URL, so it renders inside <Suspense>; the fallback is the same link without the highlight. */
function HomeTab() {
  return <HomeTabLink here={usePathname() === "/"} />;
}

function HomeTabLink({ here }: { here: boolean }) {
  return (
    <Link href="/" aria-current={here ? "page" : undefined} className={cn(TAB, here && ON)}>
      <TabIcon on={here}>
        <House aria-hidden className="size-5" strokeWidth={1.7} />
      </TabIcon>
      Home
    </Link>
  );
}

/** Opens the booking assistant; a WhatsApp link while the chat is switched off or the API can't be reached. */
function BookTab() {
  const { enabled, isOpen, open, close } = useChat();
  const body = (
    <>
      <TabIcon on={enabled && isOpen}>
        <CalendarCheck aria-hidden className="size-5" strokeWidth={1.7} />
      </TabIcon>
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
      <TabIcon on={open}>
        <ShoppingCart aria-hidden className="size-5" strokeWidth={1.7} />
        {count > 0 && (
          <span
            aria-hidden
            className="absolute right-1.5 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-forest-900 px-1 text-[10px] font-semibold tabular-nums leading-none text-ivory ring-2 ring-ivory"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </TabIcon>
      Cart
    </button>
  );
}

/** Reads the URL, so it renders inside <Suspense>; the fallback is the same link without the highlight. */
function AccountTab() {
  const here = usePathname().startsWith("/account");
  return <AccountTabLink here={here} />;
}

function AccountTabLink({ here }: { here: boolean }) {
  const { ready, signedIn } = useAuth();
  const inAccount = ready && signedIn;
  const Icon = inAccount ? CircleUserRound : UserRound;
  return (
    <Link
      href={inAccount ? "/account" : LOGIN_PATH}
      aria-current={here ? "page" : undefined}
      className={cn(TAB, here && ON)}
    >
      <TabIcon on={here}>
        <Icon aria-hidden className="size-5" strokeWidth={1.7} />
      </TabIcon>
      {inAccount ? "Account" : "Sign in"}
    </Link>
  );
}
