import Image from "next/image";
import { LockKeyhole } from "lucide-react";
import { site, whatsappHref } from "@/content/site";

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

/** Until a store URL is set in `site.apps`, a button asks on WhatsApp to be told when the app launches. */
const notifyHref = whatsappHref(`Hi, please let me know when the ${site.name} app launches.`);

const stores = [
  { name: "Google Play", href: site.apps.playStore, icon: "/apps/google-play.webp", width: 21, height: 22 },
  { name: "App Store", href: site.apps.appStore, icon: "/apps/apple.webp", width: 19, height: 22 },
];

const chip = "inline-flex h-10 items-center rounded-lg bg-white px-3 shadow-sm ring-1 ring-black/5";

export function FooterTrust() {
  return (
    <div className="grid gap-10 border-t border-ivory/10 py-10 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-16">
      <div>
        <h3 className="text-sm font-medium text-sage">Pay securely with</h3>
        <ul className="mt-4 flex flex-wrap items-center gap-2.5">
          {methods.map((m) => (
            <li key={m.name} className={chip}>
              <Image src={m.src} alt={m.name} width={m.width} height={m.height} className="h-auto w-auto" style={{ height: m.height }} />
            </li>
          ))}
          <li className="flex items-center gap-2.5 sm:ml-2">
            <span className="inline-flex items-center gap-1.5 text-[13px] text-ivory/70">
              <LockKeyhole aria-hidden className="size-3.5 text-sage" strokeWidth={1.8} />
              Payments secured by
            </span>
            <span className={chip}>
              <Image src="/payments/razorpay.webp" alt="Razorpay" width={85} height={18} className="h-auto w-auto" style={{ height: 18 }} />
            </span>
          </li>
        </ul>
      </div>

      <div>
        <h3 className="text-sm font-medium text-sage">The {site.name} app</h3>
        <ul className="mt-4 flex flex-wrap gap-2.5">
          {stores.map((s) => {
            const live = !!s.href;
            return (
              <li key={s.name}>
                <a
                  href={live ? s.href : notifyHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={live ? `Get the ${site.name} app on ${s.name}` : `${site.name} app coming soon on ${s.name}: get notified on WhatsApp`}
                  className="group inline-flex h-12 cursor-pointer items-center gap-2.5 rounded-xl bg-black px-4 text-white ring-1 ring-inset ring-ivory/25 transition-colors duration-200 hover:bg-forest-900 hover:ring-ivory/50"
                >
                  <Image src={s.icon} alt="" width={s.width} height={s.height} style={{ height: s.height, width: "auto" }} />
                  <span className="flex flex-col leading-none">
                    <span className="text-[10px] uppercase tracking-[0.08em] text-white/70">{live ? "Get it on" : "Coming soon on"}</span>
                    <span className="mt-1 text-[15px] font-semibold">{s.name}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
