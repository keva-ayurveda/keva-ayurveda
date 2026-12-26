"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Clock, MapPin, PhoneCall, X } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { clinics } from "@/content/branches";
import { consultationCopy, ONLINE_LOCATION } from "@/content/consultation";
import { cn } from "@/lib/cn";
import { bookingHref } from "@/content/site";
import { placementFrom } from "@/lib/consultation";
import { ConsultationForm, type PanelHooks } from "./consultation-form";

const copy = consultationCopy;
const CLINIC_COUNT = clinics.filter((c) => c.name !== ONLINE_LOCATION).length;

/** Long enough for the panel's slide-out (300 ms) to finish before the form is cleared. */
const RESET_AFTER_MS = 400;

/** Marks the history entry pushed on opening, so the browser's Back button closes the panel instead of the page. */
const HISTORY_KEY = "kevaBookingPanel";
const panelEntry = () => (window.history.state as Record<string, unknown> | null)?.[HISTORY_KEY] === true;
const pushPanelEntry = () =>
  window.history.pushState({ ...(window.history.state as object | null), [HISTORY_KEY]: true }, "");

/**
 * Booking in a side panel (Keva, 26 Dec 2026): every link to the booking page opens the form from the right instead,
 * over the page the visitor is on, so no "Book" button anywhere needs changing. The page itself stays for what cannot
 * open a panel: the WhatsApp chat's payment links (`#pay=`), a new tab, sign-in coming back, and visits with no script.
 *
 * Layout (Keva, 26 Dec 2026): three bands. A dark green header (title, one line, three facts with icons, close); the
 * fields on white, scrolling; and a pale green footer fixed at the bottom with the consents, the Razorpay line and the
 * buttons (the form's sticky footer). Back closes it. On phones the drawer is the full screen width with tighter
 * spacing (Keva, 26 Dec 2026); from tablets up it is a floating card set in from the edges.
 *
 * Every opening starts with an empty form. Razorpay's checkout opens over
 * the panel, so while it is open the panel stops trapping focus and ignores outside presses (the checkout is outside it).
 */
export function BookingPanel() {
  const [open, setOpen] = useState(false);
  /** Mounted on the first open only: no fee request and no "form opened" event on pages where nobody books. */
  const [used, setUsed] = useState(false);
  const [round, setRound] = useState(0);
  const [paying, setPaying] = useState(false);
  const [placement, setPlacement] = useState("direct");
  const payingRef = useRef(false);
  const openRef = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  /** Closes the panel itself; the history entry is the caller's business. */
  const shut = useCallback(() => {
    openRef.current = false;
    setOpen(false);
    // Every opening starts afresh (Keva, 26 Dec 2026): what was typed is dropped once the panel has slid away.
    setTimeout(() => setRound((n) => n + 1), RESET_AFTER_MS);
  }, []);

  /** Close from the panel (the X, Escape, an outside press, the confirmation): step back over our history entry. */
  const close = useCallback(() => {
    // Never closed under an open checkout: the payment would finish with nowhere to show it.
    if (payingRef.current || !openRef.current) return;
    if (panelEntry()) window.history.back();
    else shut();
  }, [shut]);

  // A plain click on any link to the booking page opens the panel. Capture phase, so it runs before Next's <Link>,
  // which then sees the click as handled. Modified clicks (new tab), other targets and the payment link go through to
  // the page.
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname !== bookingHref || url.hash) return;
      // On the booking page itself the form is already there.
      if (window.location.pathname === bookingHref) return;
      e.preventDefault();
      setPlacement(placementFrom(url.search) ?? "direct");
      setUsed(true);
      if (openRef.current) return;
      pushPanelEntry();
      openRef.current = true;
      setOpen(true);
    }
    // Back (or a swipe) leaves our entry: close. Mid-payment the entry is put back and the panel stays.
    function onPop() {
      if (!openRef.current || panelEntry()) return;
      if (payingRef.current) {
        pushPanelEntry();
        return;
      }
      shut();
    }
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, [shut]);

  const onNavigate = useCallback(() => {
    if (openRef.current) shut();
  }, [shut]);

  const hooks = useMemo<PanelHooks>(
    () => ({
      placement,
      onClose: close,
      onPaying: (on) => {
        payingRef.current = on;
        setPaying(on);
      },
    }),
    [placement, close],
  );

  if (!used) return null;
  return (
    <>
      <Suspense fallback={null}>
        <CloseOnNavigate onNavigate={onNavigate} />
      </Suspense>
      <Sheet open={open} onOpenChange={(next) => !next && close()} modal={!paying} disablePointerDismissal={paying}>
        <SheetContent
          side="right"
          initialFocus={titleRef}
          // Its own close button, in the header (white on the dark band).
          showCloseButton={false}
          // Phones: the sheet's own full-height, edge-to-edge drawer. From sm up a floating card: set in from the
          // screen edges, rounded. Same modifiers as the sheet's own classes (448px cap), so these replace them.
          className={cn(
            "group overflow-hidden bg-white data-[side=right]:border-0",
            "data-[side=right]:sm:inset-y-3 data-[side=right]:sm:right-3 data-[side=right]:sm:h-auto data-[side=right]:sm:w-[calc(100%-1.5rem)]",
            "data-[side=right]:sm:rounded-2xl",
            "data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-[max(50vw,42rem)]",
            "data-[side=right]:data-starting-style:translate-x-[calc(100%+1rem)] data-[side=right]:data-ending-style:translate-x-[calc(100%+1rem)]",
          )}
        >
          {/* Header: the site's dark green (the top bar, the hero's stats bar), so the panel reads as part of it.
            Once booked, the confirmation is the panel: the band gives way to it. */}
          <div className="relative shrink-0 bg-forest-950 px-4 pt-4 pb-4 text-white group-has-[[data-booking-done]]:bg-transparent group-has-[[data-booking-done]]:pb-0 group-has-[[data-booking-done]]:text-forest-900 sm:px-8 sm:pt-6 sm:pb-6">
            {/* Focus starts on the title, not the first link: no focus ring on "Sign in". */}
            <SheetTitle
              ref={titleRef}
              tabIndex={-1}
              className="pr-12 font-display text-2xl font-semibold text-white outline-none group-has-[[data-booking-done]]:sr-only sm:text-[2rem]"
            >
              {copy.title}
            </SheetTitle>
            <div className="group-has-[[data-booking-done]]:hidden">
              <SheetDescription className="mt-1 text-sm text-white/75 sm:mt-1.5 sm:text-base">{copy.panel.lead}</SheetDescription>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/90 sm:mt-5 sm:gap-x-6 sm:gap-y-2 sm:text-sm">
                <li className="flex items-center gap-2">
                  <Clock aria-hidden strokeWidth={1.75} className="size-4 text-sage" />
                  {copy.panel.facts.quick}
                </li>
                <li className="flex items-center gap-2">
                  <PhoneCall aria-hidden strokeWidth={1.75} className="size-4 text-sage" />
                  {copy.panel.facts.call}
                </li>
                <li className="flex items-center gap-2">
                  <MapPin aria-hidden strokeWidth={1.75} className="size-4 text-sage" />
                  {copy.panel.facts.clinics(CLINIC_COUNT)}
                </li>
              </ul>
            </div>
            <SheetClose
              aria-label="Close"
              className="absolute top-3 right-3 grid size-10 cursor-pointer place-items-center rounded-full transition-colors duration-200 hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-2 focus-visible:outline-sage group-has-[[data-booking-done]]:hover:bg-sage-100 sm:top-4 sm:right-5 sm:size-11"
            >
              <X aria-hidden className="size-5" />
            </SheetClose>
          </div>
          {/* Body: the fields scroll; the form's own footer (consents, fee, buttons) sticks to the bottom of this area. */}
          <div
            data-lenis-prevent
            className="@container flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-4 sm:px-8 sm:pt-6"
          >
            <ConsultationForm key={round} panel={hooks} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

/**
 * A link followed from inside the panel (sign in, the privacy policy) leaves the page: the panel goes with it.
 * Its own component under <Suspense>: usePathname() is request data on a route with params (for example
 * /checkout/confirmation/[orderNumber]), and with Cache Components that may only be read under <Suspense>, or the
 * build fails (as in the header). Rendered only once the panel has been used.
 */
function CloseOnNavigate({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  // Compared with the last address seen, not "skip the first run": React's development double mount runs the
  // effect twice, and that must not close a panel that has just opened.
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    last.current = pathname;
    onNavigate();
  }, [pathname, onNavigate]);
  return null;
}
