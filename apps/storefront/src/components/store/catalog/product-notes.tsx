import { BadgeCheck, FileText, Phone, Truck } from "lucide-react";
import { site, tel } from "@/content/site";

/** Shown on products marked `rx_required`. Wording stays "may": whether checkout asks depends on the store's prescription setting. */
export function RxNote() {
  return (
    <div className="flex gap-3.5 rounded-2xl border border-gold-500/35 bg-white/75 p-4 sm:p-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sage-100 text-gold-700">
        <FileText aria-hidden className="size-5" strokeWidth={1.7} />
      </span>
      <div>
        <p className="font-semibold text-forest-900">Prescription may be required</p>
        <p className="mt-1 text-sm leading-relaxed text-ink-soft">
          We may ask for a valid prescription from a registered doctor before this item is dispatched. Don&rsquo;t have
          one?{" "}
          <a href={tel(site.phone.consult)} className="font-medium text-gold-700 underline underline-offset-4 hover:text-forest-900">
            Consult a Keva Ayurveda doctor
          </a>
          .
        </p>
      </div>
    </div>
  );
}

/** The store's standing promises, the same ones the home page makes. */
export function TrustList() {
  const items = [
    { icon: BadgeCheck, text: "Authentic, doctor-curated" },
    { icon: Truck, text: "Delivered across India" },
  ];
  return (
    <ul className="grid gap-3 border-t border-forest-900/10 pt-6 text-sm text-forest-900 sm:grid-cols-2">
      {items.map((i) => (
        <li key={i.text} className="flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sage text-forest-950">
            <i.icon aria-hidden className="size-4" strokeWidth={1.8} />
          </span>
          {i.text}
        </li>
      ))}
      <li className="flex items-center gap-2.5 sm:col-span-2">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-900">
          <Phone aria-hidden className="size-4" strokeWidth={1.8} />
        </span>
        <span>
          Need help choosing?{" "}
          <a href={tel(site.phone.consult)} className="font-medium text-gold-700 underline underline-offset-4 hover:text-forest-900">
            Call {site.phone.consult}
          </a>
        </span>
      </li>
    </ul>
  );
}

/** Serialised JSON-LD (already escaped by lib/catalog-seo). */
export function JsonLd({ data }: { data: string }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: data }} />;
}
