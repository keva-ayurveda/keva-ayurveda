import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { Container } from "@/components/ui/container";
import { SignIn, SignInSkeleton } from "@/components/store/account/sign-in";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to see your Keva Ayurveda orders and saved addresses.",
  robots: { index: false, follow: true },
};

/** The heading is prerendered; the sign-in options load in the browser behind Suspense. */
export default function SignInPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <section aria-labelledby="signin-title" className="pb-24 pt-10 sm:pt-16">
      <Container className="max-w-md">
        <p className="mb-3 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.22em] text-gold-700">
          <span aria-hidden className="h-px w-8 bg-current opacity-60" />
          Your account
        </p>
        <h1 id="signin-title" className="text-4xl text-forest-950 sm:text-5xl">
          Sign in
        </h1>
        <p className="mt-4 leading-relaxed text-ink-soft">See your orders, track deliveries and check out faster.</p>
        <div className="mt-8">
          <Suspense fallback={<SignInSkeleton />}>
            <SignIn />
          </Suspense>
        </div>
      </Container>
    </section>
  );
}
