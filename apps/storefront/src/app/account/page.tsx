import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { Container } from "@/components/ui/container";
import { AccountSkeleton, AccountView } from "@/components/store/account/account-view";

export const metadata: Metadata = {
  title: "Your account",
  robots: { index: false, follow: false },
};

/** Nothing customer-specific is rendered on the server: the session lives in the browser. */
export default function AccountPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <section aria-labelledby="account-title" className="pb-12 sm:pb-24 pt-8 sm:pt-16">
      <Container className="max-w-3xl">
        <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
          <span aria-hidden className="h-px w-8 bg-current opacity-60" />
          Your account
        </p>
        <h1 id="account-title" className="text-4xl text-forest-950 sm:text-5xl">
          Orders and details
        </h1>
        <div className="mt-8">
          <Suspense fallback={<AccountSkeleton />}>
            <AccountView />
          </Suspense>
        </div>
      </Container>
    </section>
  );
}
