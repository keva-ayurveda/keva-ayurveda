"use client";

import Link from "next/link";
import { CircleUserRound, UserRound } from "lucide-react";
import { useAuth } from "@store/storefront-kit/react";
import { cn } from "@/lib/cn";
import { SignInLink } from "./sign-in-link";

const base =
  "grid size-11 cursor-pointer place-items-center rounded-full border border-forest-900/15 text-forest-900 transition-colors hover:border-sage hover:bg-sage-100";

/** Header link to the account, or to sign in (the sign-in dialog on desktop). Filled icon once signed in. */
export function AccountButton({ className }: { className?: string }) {
  const { ready, signedIn } = useAuth();
  if (ready && signedIn) {
    return (
      <Link href="/account" aria-label="Your account" title="Your account" className={cn(base, "border-sage bg-sage-100", className)}>
        <CircleUserRound aria-hidden className="size-5" strokeWidth={1.7} />
      </Link>
    );
  }
  return (
    <SignInLink aria-label="Sign in" title="Sign in" className={cn(base, className)}>
      <UserRound aria-hidden className="size-5" strokeWidth={1.7} />
    </SignInLink>
  );
}
