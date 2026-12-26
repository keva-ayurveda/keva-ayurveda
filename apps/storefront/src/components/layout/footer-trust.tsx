import Image from "next/image";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";
import { site } from "@/content/site";

/**
 * Footer band: the ways to pay (UPI, RuPay, Visa, Mastercard; checkout runs on Razorpay) and the Keva app on Google Play
 * and the App Store. The marks are the brands' own logos (from Wikimedia Commons, converted to WebP in public/payments
 * and public/apps), shown on white chips because acceptance marks must keep their own colours.
 */

/** Width and height are each logo's pixels scaled to the chip's 20px logo height. */
const methods = [
  { name: "UPI", src: "/payments/upi.webp", width: 57, height: 20 },
  { name: "RuPay", src: "/payments/rupay.webp", width: 64, height: 17 },
  { name: "Visa", src: "/payments/visa.webp", width: 54, height: 17 },
  { name: "Mastercard", src: "/payments/mastercard.webp", width: 32, height: 20 },
];

/** Until a store URL is set in `site.apps`, a button opens the /app coming-soon page. */
export const appStores = [
  { name: "Google Play", href: site.apps.playStore, icon: "/apps/google-play.webp", width: 21, height: 22 },
  { name: "App Store", href: site.apps.appStore, icon: "/apps/apple.webp", width: 19, height: 22 },
];

export const storeBadgeClass =
  "inline-flex h-12 items-center gap-2.5 rounded-xl bg-black px-4 text-white ring-1 ring-inset ring-ivory/25";

/** The inside of a store button: the store's logo, then "Get it on" (live) or "Coming soon on", then the store name. */
export function StoreBadgeContent({ store }: { store: (typeof appStores)[number] }) {
  return (
    <>
      <Image src={store.icon} alt="" width={store.width} height={store.height} style={{ height: store.height, width: "auto" }} />
      <span className="flex flex-col text-left leading-none">
        <span className="text-[10px] uppercase tracking-[0.08em] text-white/70">{store.href ? "Get it on" : "Coming soon on"}</span>
        <span className="mt-1 text-[15px] font-semibold">{store.name}</span>
      </span>
    </>
  );
}

const chip = "inline-flex h-8 items-center rounded-[6px] bg-white px-2 sm:h-10 sm:px-3 shadow-sm ring-1 ring-black/5";

export function FooterTrust() {
  return (
    <div className="grid gap-4 border-ivory/10 py-5 sm:gap-10 sm:border-t sm:py-10 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-16">
      <div>
        <h3 className="text-sm font-medium text-sage">Pay securely with</h3>
        <ul className="mt-2.5 flex flex-wrap items-center gap-1.5 sm:mt-4 sm:gap-2.5">
          {methods.map((m) => (
            <li key={m.name} className={chip}>
              <Image src={m.src} alt={m.name} width={m.width} height={m.height} className="h-auto w-auto" style={{ height: m.height }} />
            </li>
          ))}
          {/* a divider, then one "Secured by Razorpay" seal: the gateway is a guarantee, not a fifth way to pay */}
          <li aria-hidden className="mx-1.5 hidden h-7 w-px bg-ivory/15 sm:block" />
          <li>
            <span className={`${chip} gap-2.5`}>
              <LockKeyhole aria-hidden className="size-4 text-forest-700" strokeWidth={2} />
              <span className="text-[12px] font-medium leading-tight text-forest-950/70">Secured by</span>
              <Image src="/payments/razorpay.webp" alt="Razorpay" width={85} height={18} className="h-auto w-auto" style={{ height: 18 }} />
            </span>
          </li>
        </ul>
      </div>

      <div>
        <h3 className="text-sm font-medium text-sage">The {site.name} app</h3>
        <ul className="mt-2.5 flex flex-wrap gap-2 sm:mt-4 sm:gap-2.5">
          {appStores.map((s) =>
            s.href ? (
              <li key={s.name}>
                <a
                  href={s.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Get the ${site.name} app on ${s.name}`}
                  className={`${storeBadgeClass} cursor-pointer transition-colors duration-200 hover:bg-forest-900 hover:ring-ivory/50`}
                >
                  <StoreBadgeContent store={s} />
                </a>
              </li>
            ) : (
              <li key={s.name}>
                <Link
                  href="/app"
                  aria-label={`${site.name} app: coming soon on ${s.name}`}
                  className={`${storeBadgeClass} cursor-pointer transition-colors duration-200 hover:bg-forest-900 hover:ring-ivory/50`}
                >
                  <StoreBadgeContent store={s} />
                </Link>
              </li>
            ),
          )}
        </ul>
      </div>
    </div>
  );
}
