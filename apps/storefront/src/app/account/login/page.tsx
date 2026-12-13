import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { STORE_ENABLED } from "@/lib/store";
import { getSignInOptions } from "@/lib/sign-in-options";
import { SignIn, SignInSkeleton } from "@/components/store/account/sign-in";
import { site } from "@/content/site";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to see your Keva Ayurveda orders and saved addresses.",
  robots: { index: false, follow: true },
};

/**
 * Desktop: the photo fills the left half and the form sits centred on the right.
 * Phones: the photo fills the screen under the header and the form rises over it as a sheet at least
 * 60% of the viewport tall. The form is compact there so it fits whole; if a step needs more room
 * (the code step, a small screen) the sheet grows up over the photo rather than cutting it off.
 * The heading is prerendered. The sign-in options are read on the server (cached for a minute, see getSignInOptions),
 * so the form shows as soon as the page hydrates; the session itself is read in the browser behind Suspense.
 */
export default function SignInPage() {
  if (!STORE_ENABLED) notFound();
  return (
    <section
      aria-labelledby="signin-title"
      className="relative isolate h-[calc(100dvh-4rem-var(--tabbar-h,0px))] min-h-[34rem] overflow-hidden bg-forest-950 lg:grid lg:h-auto lg:min-h-[calc(100dvh-6rem)] lg:grid-cols-2 lg:bg-ivory"
    >
      {/* Phones: the bottom tab bar stays, so the section ends at its top edge and the sheet rises from there. */}

      {/* Desktop: the photo (with its caption shade) fades out towards the form instead of ending in a hard edge. */}
      <div className="absolute inset-x-0 top-0 bottom-[calc(60dvh-2rem)] lg:relative lg:inset-auto lg:bottom-auto lg:h-full lg:[-webkit-mask-image:linear-gradient(to_right,#000_45%,rgb(0_0_0/0.85)_62%,rgb(0_0_0/0.5)_78%,rgb(0_0_0/0.18)_90%,transparent)] lg:[mask-image:linear-gradient(to_right,#000_45%,rgb(0_0_0/0.85)_62%,rgb(0_0_0/0.5)_78%,rgb(0_0_0/0.18)_90%,transparent)]">
        <Image
          src="/images/store/yoga-sunrise.webp"
          alt="A woman holding a low lunge with one arm raised, silhouetted against a sunrise over the sea"
          fill
          priority
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="load-zoom object-cover object-[62%_45%] lg:object-[70%_50%]"
        />
        <div aria-hidden className="absolute inset-0 hidden bg-gradient-to-t from-forest-950/80 via-forest-950/10 to-transparent lg:block" />
        <div className="absolute inset-x-0 bottom-0 hidden p-12 text-ivory lg:block xl:p-16">
          <p className="max-w-sm text-balance font-display text-2xl font-medium leading-tight tracking-tight">
            Authentic, Affordable &amp; Accessible Ayurveda
          </p>
          <p className="mt-2.5 text-xs text-ivory/75">From the doctors and pharmacy of {site.name}.</p>
        </div>
      </div>

      <div
        data-lenis-prevent
        className="absolute inset-x-0 bottom-0 z-10 max-h-[calc(100%-1.5rem)] min-h-[60dvh] overflow-y-auto overscroll-contain rounded-t-[1.75rem] bg-ivory px-5 pb-[max(1.25rem,calc(env(safe-area-inset-bottom)-var(--tabbar-h,0px)))] pt-3 shadow-[0_-18px_40px_-20px_rgb(13_31_23/0.55)] max-lg:motion-safe:animate-in max-lg:motion-safe:slide-in-from-bottom-12 max-lg:motion-safe:duration-500 sm:px-8 lg:static lg:flex lg:h-auto lg:max-h-none lg:min-h-0 lg:items-center lg:justify-center lg:overflow-visible lg:rounded-none lg:px-12 lg:py-16 lg:shadow-none"
      >
        <span aria-hidden className="mx-auto mb-4 block h-1 w-10 rounded-full bg-forest-900/15 lg:hidden" />
        <div className="mx-auto w-full max-w-md">
          <h1 id="signin-title" className="text-xl font-medium text-forest-950 sm:text-3xl">
            Sign in to {site.name}
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-soft lg:mt-2.5">
            See your orders, track deliveries and check out faster.
          </p>
          <div className="mt-4 lg:mt-9">
            <Suspense fallback={<SignInSkeleton plain />}>
              <SignInForm />
            </Suspense>
          </div>
        </div>
      </div>
    </section>
  );
}

/** The form with the options read on the server, so it needn't wait for them in the browser. */
async function SignInForm() {
  const initial = await getSignInOptions();
  return <SignIn plain compact initial={initial ?? undefined} />;
}
