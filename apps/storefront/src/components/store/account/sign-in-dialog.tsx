"use client";

import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { site } from "@/content/site";
import { loadSignInOptions } from "@/lib/sign-in-options-client";
import type { SignInProps } from "./sign-in";

/** Desktop and up: where the sign-in dialog replaces the full sign-in page. Matches Tailwind's `lg`. */
export const SIGN_IN_DIALOG_QUERY = "(min-width: 1024px)";

type OpenSignIn = (next?: string) => void;

/** `null` when there is no dialog (shop switched off): callers then just follow their link. */
const SignInDialogContext = createContext<OpenSignIn | null>(null);
export const useSignInDialog = () => useContext(SignInDialogContext);

const loadForm = () => import("./sign-in").then((m) => m.SignIn);

/**
 * Warms the dialog: the form's code and the sign-in options (read once per session). SignInLink calls it when the
 * pointer moves onto or focuses the link, so by the click the form usually opens at its full size with no skeleton.
 */
export function prefetchSignIn() {
  void loadForm().catch(() => {});
  void loadSignInOptions();
}

/** The form is only needed once someone heads for the dialog, so it loads then rather than on every page. */
const SignIn = dynamic<SignInProps>(
  loadForm,
  {
    ssr: false,
    loading: () => <FormPlaceholder />,
  },
);

function FormPlaceholder() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading sign-in options"
      className="grid gap-3"
    >
      <span className="h-11 animate-pulse rounded-full bg-forest-900/[0.06] motion-reduce:animate-none" />
      <span className="mt-4 h-4 w-40 animate-pulse rounded bg-forest-900/[0.06] motion-reduce:animate-none" />
      <span className="h-11 animate-pulse rounded-xl bg-forest-900/[0.06] motion-reduce:animate-none" />
      <span className="h-11 animate-pulse rounded-full bg-forest-900/[0.06] motion-reduce:animate-none" />
    </div>
  );
}

/**
 * Sign in without leaving the page. Opened by SignInLink on desktop widths; phones keep the full
 * /account/login page with its bottom sheet. Once signed in the dialog closes and the current page
 * refreshes; Google sign-in returns to the page it started from (or `next`, when the opener gives one).
 *
 * Layout: from `lg` a two-column card (photo left, form right); narrower, or if the window shrinks while
 * it is open, one column with the photo dropped. The card never exceeds the viewport: the form column
 * scrolls inside it on short screens.
 */
export function SignInDialogProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  // The dialog is mounted on first open only: nothing extra in the server HTML or on pages where nobody signs in.
  const [mounted, setMounted] = useState(false);
  const [next, setNext] = useState("/account");

  const openSignIn = useCallback<OpenSignIn>((target) => {
    prefetchSignIn();
    setNext(target ?? `${window.location.pathname}${window.location.search}`);
    setMounted(true);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo(() => openSignIn, [openSignIn]);

  return (
    <SignInDialogContext.Provider value={value}>
      {children}
      {mounted && (
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-[70] bg-forest-950/45 transition-opacity duration-300 ease-out data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-[3px] motion-reduce:transition-none" />
            <Dialog.Popup className="fixed left-1/2 top-1/2 z-[70] flex max-h-[calc(100dvh-2rem)] flex-col w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[1.75rem] bg-ivory shadow-[0_40px_80px_-30px_rgb(13_31_23/0.55)] outline-none ring-1 ring-forest-900/10 transition-[opacity,scale] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0 motion-reduce:transition-none lg:max-h-[min(44rem,calc(100dvh-4rem))] lg:max-w-[60rem] lg:flex-row">
              <div className="relative hidden shrink-0 lg:block lg:w-[47.5%]">
                <Image
                  src="/images/store/yoga-sunrise.jpg"
                  alt=""
                  fill
                  sizes="30rem"
                  className="object-cover object-[70%_50%]"
                />
                <div
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-forest-950/85 via-forest-950/15 to-transparent"
                />
                <div className="absolute inset-x-0 bottom-0 p-10 text-ivory">
                  <p className="max-w-xs text-balance font-display text-xl font-medium leading-tight tracking-tight">
                    Authentic, Affordable &amp; Accessible Ayurveda
                  </p>
                  <p className="mt-2 text-xs text-ivory/75">
                    From the doctors and pharmacy of {site.name}.
                  </p>
                </div>
              </div>

              <div
                data-lenis-prevent
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-8 pt-12 sm:px-9 lg:flex lg:flex-col lg:justify-center-safe lg:px-12 lg:py-14"
              >
                <Dialog.Title className="pr-8 text-xl font-medium text-forest-950 sm:text-2xl">
                  Sign in to {site.name}
                </Dialog.Title>
                <Dialog.Description className="mt-1.5 text-sm leading-relaxed text-ink-soft">
                  See your orders, track deliveries and check out faster.
                </Dialog.Description>
                <div className="mt-6">
                  <Suspense fallback={<FormPlaceholder />}>
                    {open && <SignIn plain next={next} onDone={close} />}
                  </Suspense>
                </div>
              </div>

              <Dialog.Close
                aria-label="Close sign-in"
                className="absolute right-3 top-3 grid size-11 cursor-pointer place-items-center rounded-full text-forest-900 transition-colors hover:bg-sage-100 focus-visible:bg-sage-100 focus-visible:outline-2 focus-visible:outline-gold-500 sm:right-4 sm:top-4"
              >
                <X aria-hidden className="size-5" />
              </Dialog.Close>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>
      )}
    </SignInDialogContext.Provider>
  );
}
