"use client";

import Link from "next/link";
import type { ComponentProps, MouseEvent } from "react";
import { LOGIN_PATH } from "@/lib/auth";
import { prefetchSignIn, SIGN_IN_DIALOG_QUERY, useSignInDialog } from "./sign-in-dialog";

type Props = Omit<ComponentProps<typeof Link>, "href"> & {
  /** Where to go after signing in. Defaults to staying on the current page. */
  next?: string;
};

/**
 * A link to sign in. On desktop widths a plain click opens the sign-in dialog over the current page;
 * on phones and tablets, with a modifier key (new tab / window), without JavaScript, or when already on
 * the sign-in page, it is an ordinary link to /account/login.
 */
export function SignInLink({ next, onClick, onPointerEnter, onFocus, ...props }: Props) {
  const openSignIn = useSignInDialog();
  const href = next ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}` : LOGIN_PATH;

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    // The address is read at click time, not with usePathname(): this link sits in the header of every page,
    // and that hook outside <Suspense> stops pages with a runtime param from prerendering.
    if (e.defaultPrevented || !openSignIn || window.location.pathname === LOGIN_PATH) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!window.matchMedia(SIGN_IN_DIALOG_QUERY).matches) return;
    e.preventDefault();
    openSignIn(next);
  };

  // Heading for the dialog: load its form and options now, so it opens ready.
  const warm = () => {
    if (openSignIn && window.location.pathname !== LOGIN_PATH && window.matchMedia(SIGN_IN_DIALOG_QUERY).matches) prefetchSignIn();
  };

  return (
    <Link
      href={href}
      onClick={handleClick}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        warm();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        warm();
      }}
      {...props}
    />
  );
}
