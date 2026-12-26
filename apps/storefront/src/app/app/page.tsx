import type { Metadata } from "next";
import { CalendarCheck, Leaf, PackageSearch, ShoppingBag, Smartphone } from "lucide-react";
import { appStores, StoreBadgeContent, storeBadgeClass } from "@/components/layout/footer-trust";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { bookingHref, site } from "@/content/site";

const description = `The ${site.name} app is coming soon to Google Play and the App Store. Until then, book a consultation, shop and track orders on this website.`;

/* Kept out of search results while there is no app to download; drop `robots` once the store links are in `site.apps`. */
export const metadata: Metadata = {
  title: "The app: coming soon",
  description,
  alternates: { canonical: "/app" },
  robots: { index: false, follow: true },
};

/** What a visitor can already do on the website: each card links to it, so the page is never a dead end. */
const today = [
  { Icon: CalendarCheck, title: "Book a consultation", body: "Pick a doctor, a clinic or an online call, and a time that suits you.", href: `${bookingHref}?from=app-page` },
  { Icon: ShoppingBag, title: "Shop Ayurvedic products", body: "Medicines, oils and wellness products, delivered to your door.", href: "/shop" },
  { Icon: PackageSearch, title: "Track your order", body: "See where your parcel is with your order number.", href: "/track" },
];

export default function AppComingSoonPage() {
  return (
    <>
      <section aria-labelledby="app-title" className="relative isolate overflow-clip py-12 sm:py-28 lg:py-32">
        <div aria-hidden className="bg-mesh absolute inset-0 -z-10" />
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 -z-10 size-[34rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(147_218_151/0.45),transparent)] blur-2xl"
        />
        <Container className="text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-full bg-sage text-forest-950 shadow-soft">
            <Smartphone aria-hidden className="size-7" strokeWidth={1.5} />
          </span>
          <p className="mt-6 inline-block rounded-full bg-sage-100 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-forest-900">
            Coming soon
          </p>
          <h1 id="app-title" className="mx-auto mt-5 max-w-2xl text-balance text-4xl font-semibold leading-tight text-forest-900 sm:text-5xl lg:text-6xl">
            The {site.name} app is on its way
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-ink-soft sm:text-lg">
            We&rsquo;re building {site.name} for your phone, on Android and iPhone. It isn&rsquo;t in the stores yet:
            until it is, everything below works right here on the website.
          </p>
          <ul aria-label="App stores" className="mt-8 flex flex-wrap justify-center gap-3">
            {appStores.map((s) => (
              <li key={s.name}>
                {s.href ? (
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={`${storeBadgeClass} cursor-pointer hover:bg-forest-900`}>
                    <StoreBadgeContent store={s} />
                  </a>
                ) : (
                  <span className={`${storeBadgeClass} cursor-default opacity-90`}>
                    <StoreBadgeContent store={s} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Container>
      </section>

      <section aria-labelledby="today-title" className="pb-12 sm:pb-28">
        <Container>
          <h2 id="today-title" className="flex items-center justify-center gap-2 text-center text-2xl font-semibold text-forest-900 sm:text-3xl">
            <Leaf aria-hidden className="size-5 text-forest-700" strokeWidth={1.6} />
            Everything works on the website today
          </h2>
          <ul className="mx-auto mt-7 sm:mt-10 grid max-w-5xl gap-4 sm:grid-cols-3">
            {today.map(({ Icon, title, body, href }) => (
              <li key={title}>
                <a
                  href={href}
                  className="group flex h-full cursor-pointer flex-col rounded-2xl bg-white p-6 shadow-soft ring-1 ring-forest-900/8 transition-shadow duration-200 hover:ring-forest-900/20"
                >
                  <Icon aria-hidden className="size-6 text-forest-700" strokeWidth={1.6} />
                  <span className="mt-4 text-lg font-semibold text-forest-900 group-hover:underline">{title}</span>
                  <span className="mt-2 text-[0.9375rem] leading-relaxed text-ink-soft">{body}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="mt-7 sm:mt-10 flex justify-center">
            <CtaLink href="/">Back to home</CtaLink>
          </div>
        </Container>
      </section>
    </>
  );
}
