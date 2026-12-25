import Link from "next/link";
import { CookieSettingsButton } from "@/components/analytics/site-analytics";
import { ArrowUpRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { FacebookIcon, InstagramIcon, XIcon, YoutubeIcon } from "@/components/ui/social-icons";
import { Logo } from "@/components/ui/logo";
import { FooterTrust } from "@/components/layout/footer-trust";
import { footerBranches, headOfficeMapsUrl } from "@/content/branches";
import { bookingHref, footerImageNote, footerNav, site, tel } from "@/content/site";

const socials = [
  { name: "Facebook", href: site.social.facebook, Icon: FacebookIcon },
  { name: "Instagram", href: site.social.instagram, Icon: InstagramIcon },
  { name: "X (Twitter)", href: site.social.twitter, Icon: XIcon },
  { name: "YouTube", href: site.social.youtube, Icon: YoutubeIcon },
].filter((s) => s.href);

/** The footer shows only the opening sentence of the about text; the full story lives on /about-us. */
const intro = site.about.split(/(?<=\.)\s/)[0];

const heading = "text-sm font-medium text-sage";
const link = "text-[15px] text-ivory/70 transition-colors duration-200 hover:text-ivory";

export function Footer() {
  return (
    <footer className="relative isolate overflow-hidden bg-forest-950 text-ivory">
      {/* one soft glow, top right, so the dark panel isn't flat */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(48rem_28rem_at_100%_0%,rgb(147_218_151/0.12),transparent_70%)]"
      />

      <Container>
        {/* invitation */}
        <div className="flex flex-col gap-8 py-16 sm:py-20 lg:flex-row lg:items-end lg:justify-between lg:gap-16 lg:pb-16 lg:pt-24">
          <h2 className="max-w-2xl text-balance font-display text-3xl font-light leading-[1.15] tracking-tight sm:text-4xl lg:text-5xl">
            Authentic, Affordable &amp; Accessible Ayurveda for all.
          </h2>
          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Link
              href={`${bookingHref}?from=footer`}
              className="group inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full bg-sage px-7 text-[15px] font-medium text-forest-950 transition-colors duration-200 hover:bg-sage-100"
            >
              Make an appointment
              <ArrowUpRight aria-hidden className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            <a
              href={tel(site.phone.consult)}
              className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full px-6 text-[15px] text-ivory ring-1 ring-inset ring-ivory/20 transition-colors duration-200 hover:bg-ivory/5 hover:ring-ivory/40"
            >
              <Phone aria-hidden className="size-4 text-sage" strokeWidth={1.6} />
              {site.phone.consult}
            </a>
          </div>
        </div>

        {/* brand, links and contact */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-12 border-t border-ivory/10 py-14 sm:grid-cols-12 sm:gap-x-10 lg:py-16">
          <div className="col-span-2 sm:col-span-12 lg:col-span-4 lg:pr-8">
            <Logo tone="light" />
            <p className="mt-6 max-w-sm text-[15px] leading-relaxed text-ivory/70">{intro}</p>
            {/* a short note on images, under the brand's intro; the disclaimer has the full wording */}
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-ivory/55">
              {footerImageNote.text}{" "}
              <Link href={footerImageNote.link.href} className="text-ivory/80 underline underline-offset-4 transition-colors hover:text-ivory">
                {footerImageNote.link.label}
              </Link>
            </p>
            {socials.length > 0 && (
              <ul className="mt-8 flex gap-2.5">
                {socials.map(({ name, href, Icon }) => (
                  <li key={name}>
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`${site.name} on ${name}`}
                      className="grid size-10 cursor-pointer place-items-center rounded-full text-ivory/80 ring-1 ring-inset ring-ivory/15 transition-colors duration-200 hover:bg-ivory hover:text-forest-950"
                    >
                      <Icon aria-hidden className="size-4" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {footerNav.map((col, i) => (
            <nav key={col.title} aria-label={col.title} className={i === 0 ? "sm:col-span-4 lg:col-span-2" : "sm:col-span-4 lg:col-span-3"}>
              <h3 className={heading}>{col.title}</h3>
              <ul className="mt-5 space-y-3">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link href={l.href} className={link}>{l.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}

          <div className="col-span-2 sm:col-span-4 lg:col-span-3">
            <h3 className={heading}>Get in touch</h3>
            <ul className="mt-5 space-y-5 text-[15px]">
              <li className="flex gap-3">
                <Phone aria-hidden className="mt-0.5 size-4 shrink-0 text-ivory/45" strokeWidth={1.6} />
                <div className="space-y-1">
                  <a href={tel(site.phone.consult)} className="block text-ivory transition-colors hover:text-sage">{site.phone.consult}</a>
                  <a href={tel(site.phone.treatment)} className="block text-ivory transition-colors hover:text-sage">{site.phone.treatment}</a>
                </div>
              </li>
              <li className="flex gap-3">
                <Mail aria-hidden className="mt-0.5 size-4 shrink-0 text-ivory/45" strokeWidth={1.6} />
                <a href={`mailto:${site.email}`} className="break-all text-ivory transition-colors hover:text-sage">{site.email}</a>
              </li>
              <li className="flex gap-3">
                <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-ivory/45" strokeWidth={1.6} />
                <span className="text-ivory/70">{site.hours}</span>
              </li>
            </ul>
          </div>
        </div>

        {/* where to find us */}
        <div className="grid gap-x-10 gap-y-10 border-t border-ivory/10 py-12 sm:grid-cols-12 lg:py-14">
          <div className="sm:col-span-5 lg:col-span-4 lg:pr-8">
            <h3 className={heading}>Head office</h3>
            <a
              href={headOfficeMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group mt-4 flex max-w-xs gap-3 text-[15px] leading-relaxed text-ivory/70 transition-colors duration-200 hover:text-ivory"
            >
              <MapPin aria-hidden className="mt-1 size-4 shrink-0 text-ivory/45 transition-colors group-hover:text-sage" strokeWidth={1.6} />
              <span className="underline-offset-4 group-hover:underline">
                {site.address}
                <span className="sr-only"> (opens Google Maps in a new tab)</span>
              </span>
            </a>
          </div>
          <div className="sm:col-span-7 lg:col-span-8">
            <h3 className={heading}>Our branches</h3>
            {/* each centre opens its own Google Maps listing in a new tab */}
            <ul className="mt-4 grid grid-cols-1 gap-x-8 gap-y-2.5 text-[15px] min-[420px]:grid-cols-2 lg:grid-cols-3">
              {footerBranches.map((c) => (
                <li key={c.name}>
                  <a
                    href={c.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-start gap-2 text-ivory/70 transition-colors duration-200 hover:text-ivory"
                  >
                    <MapPin aria-hidden className="mt-[3px] size-3.5 shrink-0 text-ivory/40 transition-colors group-hover:text-sage" strokeWidth={1.6} />
                    <span className="underline-offset-4 group-hover:underline">
                      {c.name}
                      <span className="sr-only"> (opens Google Maps in a new tab)</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* ways to pay, and the app */}
        <FooterTrust />

        {/* legal */}
        <div className="flex flex-col gap-3 border-t border-ivory/10 py-8 text-[13px] text-ivory/55 sm:flex-row sm:items-center sm:justify-between">
          <p>
            © 2018–25 {site.name}. All rights reserved. Serving since 2011.
            <span aria-hidden className="mx-2 text-ivory/25">|</span>
            <CookieSettingsButton className="cursor-pointer underline-offset-4 transition-colors hover:text-ivory hover:underline" />
          </p>
          <p>
            Designed and developed by{" "}
            <a
              href="https://thecoderhouse.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-ivory/80 underline-offset-4 transition-colors hover:text-ivory hover:underline"
            >
              thecoderhouse.com
            </a>
          </p>
        </div>
      </Container>
    </footer>
  );
}
