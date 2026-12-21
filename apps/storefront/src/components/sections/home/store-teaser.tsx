import { createElement } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, BadgeCheck, ChevronRight, House, Package, Phone, Truck } from "lucide-react";
import { Container } from "@/components/ui/container";
import { Reveal } from "@/components/ui/reveal";
import { iconFor } from "@/components/store/catalog/category-cards";
import { site, tel } from "@/content/site";
import { browsableCollections, getShopData } from "@/lib/catalog";
import { STORE_ENABLED } from "@/lib/store";
import { cn } from "@/lib/cn";

/** Shown in place of real categories while the shop is switched off (the button then goes to site.store). */
const OFFLINE_CATEGORIES = ["Ayurvedic Medicines", "Herbal Oils", "Skin Care", "Hair Care", "Immunity Boosters", "Wellness Kits"];

type Tile = { title: string; href: string; external?: boolean };

const promises = [
  { icon: BadgeCheck, text: "Authentic, doctor-curated" },
  { icon: Truck, text: "Delivered across India" },
];

/**
 * Stands in for the teaser while its categories are still being read: the same dark panel at about the same
 * height, so the sections below do not jump when the real one arrives.
 */
export function StoreTeaserFallback() {
  return (
    <section aria-hidden className="py-12 sm:py-16 lg:py-24">
      <Container>
        <div className="min-h-[20rem] rounded-[1.75rem] bg-forest-950 lg:min-h-[36rem] lg:rounded-[2.25rem]" />
      </Container>
    </section>
  );
}

/**
 * "Keva Store" on the home page: a deep-forest panel over the spice-tray photo (the same look as the
 * /shop hero, so the click-through feels continuous). Desktop adds small category tiles and a
 * delivery route (parcel → house) in the corner; phones and tablets get the message and the button only, in a
 * compact panel half the screen tall (20rem at least, for short phones). No product cards here: the shop page is where products live.
 */
export async function StoreTeaser() {
  const data = STORE_ENABLED ? await getShopData() : null;
  // Real categories first; while fewer than three are published, Featured / New Arrivals / Sale fill in.
  const live = data ? browsableCollections(data) : [];
  const ordered = [...live.filter((c) => !c.merchandising), ...live.filter((c) => c.merchandising)];
  const tiles: Tile[] = STORE_ENABLED
    ? (live.filter((c) => !c.merchandising).length >= 3 ? ordered.filter((c) => !c.merchandising) : ordered)
        .slice(0, 6)
        .map((c) => ({ title: c.title, href: `/collections/${c.handle}` }))
    : OFFLINE_CATEGORIES.map((t) => ({ title: t, href: site.store, external: true }));
  const shopHref = STORE_ENABLED ? "/shop" : site.store;

  return (
    <section aria-labelledby="store-title" className="relative isolate overflow-clip py-12 sm:py-16 lg:py-24">
      <Container>
        <Reveal slow>
          <div className="relative isolate overflow-hidden rounded-[1.75rem] bg-forest-950 text-ivory shadow-lift lg:grid lg:min-h-[36rem] lg:grid-cols-12 lg:rounded-[2.25rem]">
            {/* The photo: behind everything on phones (heavily shaded), the right side on desktop. */}
            <div aria-hidden className="absolute inset-0 -z-10 lg:left-[34%]">
              <Image
                src="/images/store/spice-tray.jpg"
                alt=""
                fill
                sizes="(min-width: 1024px) 66vw, 100vw"
                className="object-cover object-[30%_50%]"
              />
              <div className="absolute inset-0 bg-forest-950/75 lg:bg-transparent lg:bg-gradient-to-r lg:from-forest-950 lg:via-forest-950/45 lg:to-forest-950/15" />
            </div>

            {/* The message */}
            <div className="flex h-[50svh] min-h-[20rem] flex-col justify-center px-5 py-5 sm:px-10 sm:py-8 lg:col-span-5 lg:h-auto lg:min-h-0 lg:py-16 lg:pl-14 lg:pr-6">
              <p className="flex items-center gap-2.5 text-xs font-medium text-sage sm:text-sm">
                <span className="relative grid size-2.5 place-items-center">
                  <span aria-hidden className="absolute inline-flex size-full animate-ping rounded-full bg-sage/60 motion-reduce:animate-none" />
                  <span aria-hidden className="relative size-2 rounded-full bg-sage" />
                </span>
                The Keva Ayurveda Store is now online
              </p>

              <h2
                id="store-title"
                className="mt-2.5 text-balance font-display text-[1.6rem] font-medium leading-[1.06] tracking-tight text-ivory sm:mt-4 sm:text-5xl lg:text-[3.4rem]"
              >
                Authentic Ayurveda, delivered to your doorstep.
              </h2>
              <p className="mt-2 max-w-md text-sm leading-snug text-ivory/75 sm:mt-4 sm:text-lg sm:leading-relaxed">
                <span className="lg:hidden">Medicines, oils and wellness essentials, chosen by our doctors.</span>
                <span className="max-lg:hidden">
                  Medicines, oils and wellness essentials chosen by our doctors, with the same Authentic, Affordable &amp;
                  Accessible promise as our clinics.
                </span>
              </p>

              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-ivory/85 sm:mt-5 sm:gap-x-6 sm:gap-y-2 sm:text-sm">
                {promises.map((p) => (
                  <li key={p.text} className="flex items-center gap-2">
                    <p.icon aria-hidden className="size-4 text-sage" strokeWidth={1.8} />
                    {p.text}
                  </li>
                ))}
              </ul>

              <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-1 sm:mt-6 sm:gap-y-3 lg:mt-9">
                {STORE_ENABLED ? (
                  <Link
                    href={shopHref}
                    className="group inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-sage px-6 text-sm sm:min-h-13 sm:px-7 font-semibold text-forest-950 shadow-[0_14px_30px_-12px_rgb(147_218_151/0.55)] transition-[translate,background-color] duration-300 hover:-translate-y-0.5 hover:bg-sage-100"
                  >
                    Shop the store
                    <ArrowRight aria-hidden className="size-4 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </Link>
                ) : (
                  <a
                    href={shopHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-sage px-6 text-sm sm:min-h-13 sm:px-7 font-semibold text-forest-950 shadow-[0_14px_30px_-12px_rgb(147_218_151/0.55)] transition-[translate,background-color] duration-300 hover:-translate-y-0.5 hover:bg-sage-100"
                  >
                    Visit our store
                    <ArrowUpRight aria-hidden className="size-4" />
                  </a>
                )}
                <a
                  href={tel(site.phone.consult)}
                  className="inline-flex min-h-10 items-center gap-2 text-xs text-ivory/70 underline-offset-4 hover:text-ivory hover:underline sm:text-sm"
                >
                  <Phone aria-hidden className="size-3.5" />
                  Need help choosing? Call {site.phone.consult}
                </a>
              </div>
            </div>

            {/* Desktop: small category tiles, and the delivery route in the bottom-right corner */}
            <div className="relative hidden px-10 pb-36 pt-14 lg:col-span-7 lg:flex lg:items-center lg:justify-center xl:px-14">
              {tiles.length > 0 && (
                <nav aria-label="Shop by category" className="w-full max-w-lg">
                  <ul className="grid grid-cols-3 gap-3">
                    {tiles.map((t) => (
                      <li key={t.title}>
                        <CategoryTile tile={t} />
                      </li>
                    ))}
                  </ul>
                </nav>
              )}
              <DeliveryRoute className="absolute bottom-8 right-8 xl:bottom-10 xl:right-10" />
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}

function CategoryTile({ tile }: { tile: Tile }) {
  const cls =
    "group flex h-full min-h-24 flex-col justify-between gap-3 rounded-2xl bg-sage-100/90 p-3.5 shadow-[0_14px_30px_-18px_rgb(0_0_0/0.6)] ring-1 ring-white/40 backdrop-blur-md transition-[background-color,box-shadow,translate] duration-300 hover:-translate-y-0.5 hover:bg-sage hover:ring-white/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sage motion-reduce:hover:translate-y-0";
  const body = (
    <>
      <span aria-hidden className="grid size-9 place-items-center rounded-full bg-forest-950/10 text-forest-800 transition-colors duration-300 group-hover:bg-forest-950 group-hover:text-sage">
        {createElement(iconFor(tile.title), { className: "size-[18px]", strokeWidth: 1.7 })}
      </span>
      {/* chevron tells shoppers the card opens that category; it nudges right on hover */}
      <span className="flex items-end justify-between gap-2">
        <span className="text-sm font-semibold leading-snug text-forest-950">{tile.title}</span>
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-forest-950/10 text-forest-900 transition-[translate,background-color,color] duration-300 group-hover:translate-x-0.5 group-hover:bg-forest-950 group-hover:text-sage motion-reduce:group-hover:translate-x-0">
          <ChevronRight className="size-3.5" strokeWidth={2.2} />
        </span>
      </span>
    </>
  );
  return tile.external ? (
    <a href={tile.href} target="_blank" rel="noopener noreferrer" className={cls}>
      {body}
    </a>
  ) : (
    <Link href={tile.href} className={cls}>
      {body}
    </Link>
  );
}

/**
 * The delivery picture: a parcel, a dashed road and a house, with a small truck driving the road on a
 * loop (held still midway when the visitor prefers reduced motion). Decorative apart from its caption.
 */
function DeliveryRoute({ className }: { className?: string }) {
  return (
    <div className={cn("w-72 rounded-2xl bg-ivory p-4 text-forest-950 shadow-[0_28px_56px_-24px_rgb(0_0_0/0.7)]", className)}>
      <div aria-hidden className="flex items-center gap-2">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-100 text-forest-900">
          <Package className="size-5" strokeWidth={1.7} />
        </span>
        <span className="relative h-10 w-36 shrink-0">
          {/* the road */}
          <span className="absolute inset-x-0 top-1/2 border-t-2 border-dashed border-forest-900/25" />
          {/* the truck: a 2rem badge driving a 7rem run, so it stops just short of the house */}
          <span className="absolute left-0 top-1/2 -mt-4 grid size-8 place-items-center rounded-full bg-forest-900 text-sage shadow-soft motion-safe:animate-deliver motion-reduce:translate-x-14">
            <Truck className="size-4" strokeWidth={1.8} />
          </span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-forest-900 text-sage">
          <House className="size-5" strokeWidth={1.7} />
        </span>
      </div>
      <p className="mt-3 text-sm font-semibold">From our pharmacy to your door</p>
      <p className="mt-0.5 text-xs text-ink-soft">Delivered across India</p>
    </div>
  );
}
