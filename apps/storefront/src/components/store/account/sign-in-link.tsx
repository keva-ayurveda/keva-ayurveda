"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps, MouseEvent } from "react";
import { LOGIN_PATH } from "@/lib/auth";
import { SIGN_IN_DIALOG_QUERY, useSignInDialog } from "./sign-in-dialog";

type Props = Omit<ComponentProps<typeof Link>, "href"> & {
  /** Where to go after signing in. Defaults to staying on the current page. */
  next?: string;
};

/**
 * A link to sign in. On desktop widths a plain click opens the sign-in dialog over the current page;
 * on phones and tablets, with a modifier key (new tab / window), without JavaScript, or when already on
 * the sign-in page, it is an ordinary link to /account/login.
 */
export function SignInLink({ next, onClick, ...props }: Props) {
  const openSignIn = useSignInDialog();
  const pathname = usePathname();
  const href = next ? `${LOGIN_PATH}?next=${encodeURIComponent(next)}` : LOGIN_PATH;

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || !openSignIn || pathname === LOGIN_PATH) return;
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!window.matchMedia(SIGN_IN_DIALOG_QUERY).matches) return;
    e.preventDefault();
    openSignIn(next);
  };

  return <Link href={href} onClick={handleClick} {...props} />;
}
