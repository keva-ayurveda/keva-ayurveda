"use client";

import Link from "next/link";
import { CircleUserRound, UserRound } from "lucide-react";
import { useAuth } from "@store/storefront-kit/react";
import { LOGIN_PATH } from "@/lib/auth";
import { cn } from "@/lib/cn";

/** Header link to the account, or to sign in. Filled icon once signed in. */
export function AccountButton({ className }: { className?: string }) {
  const { ready, signedIn } = useAuth();
  const inAccount = ready && signedIn;
  const Icon = inAccount ? CircleUserRound : UserRound;
  return (
    <Link
      href={inAccount ? "/account" : LOGIN_PATH}
      aria-label={inAccount ? "Your account" : "Sign in"}
      title={inAccount ? "Your account" : "Sign in"}
      className={cn(
        "grid size-11 cursor-pointer place-items-center rounded-full border border-forest-900/15 text-forest-900 transition-colors hover:border-sage hover:bg-sage-100",
        inAccount && "border-sage bg-sage-100",
        className,
      )}
    >
      <Icon aria-hidden className="size-5" strokeWidth={1.7} />
    </Link>
  );
}
