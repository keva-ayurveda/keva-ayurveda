import Link from "next/link";
import { CookieSettingsButton } from "@/components/analytics/site-analytics";
import { ArrowUpRight, Clock, Mail, MapPin, Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { FacebookIcon, InstagramIcon, XIcon, YoutubeIcon } from "@/components/ui/social-icons";
import { Logo } from "@/components/ui/logo";
import { FooterGroup } from "@/components/layout/footer-group";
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

const link = "text-sm text-ivory/70 max-sm:block max-sm:py-1.5 sm:text-[15px] transition-colors duration-200 hover:text-ivory";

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
        <div className="flex flex-col gap-4 pb-6 pt-8 sm:gap-8 sm:py-20 lg:flex-row lg:items-end lg:justify-between lg:gap-16 lg:pb-16 lg:pt-24">
          <h2 className="max-w-2xl text-balance font-display text-2xl font-light leading-[1.15] tracking-tight sm:text-4xl lg:text-5xl">
            Authentic, Affordable &amp; Accessible Ayurveda for all.
          </h2>
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 lg:shrink-0">
            <Link
              href={`${bookingHref}?from=footer`}
              className="group inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-sage px-4 text-sm sm:min-h-12 sm:gap-2 sm:px-7 sm:text-[15px] font-medium text-forest-950 transition-colors duration-200 hover:bg-sage-100"
            >
              Make an appointment
              <ArrowUpRight aria-hidden className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
            <a
              href={tel(site.phone.consult)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-4 text-sm sm:min-h-12 sm:gap-2 sm:px-6 sm:text-[15px] text-ivory ring-1 ring-inset ring-ivory/20 transition-colors duration-200 hover:bg-ivory/5 hover:ring-ivory/40"
            >
              <Phone aria-hidden className="size-4 text-sage" strokeWidth={1.6} />
              {site.phone.consult}
            </a>
          </div>
        </div>

        {/* brand, links and contact */}
        <div className="grid border-t border-ivory/10 pt-6 sm:grid-cols-12 sm:gap-x-10 sm:gap-y-12 sm:py-14 lg:py-16">
          <div className="max-sm:pb-4 sm:col-span-12 lg:col-span-4 lg:pr-8">
            <Logo tone="light" />
            <p className="mt-3 max-w-sm text-sm sm:mt-6 sm:text-[15px] leading-relaxed text-ivory/70">{intro}</p>
            {/* a short note on images, under the brand's intro; the disclaimer has the full wording */}
            <p className="mt-2 max-w-sm text-xs sm:mt-3 sm:text-[13px] leading-relaxed text-ivory/55">
              {footerImageNote.text}{" "}
              <Link href={footerImageNote.link.href} className="text-ivory/80 underline underline-offset-4 transition-colors hover:text-ivory">
                {footerImageNote.link.label}
              </Link>
            </p>
            {socials.length > 0 && (
              <ul className="mt-4 flex gap-2.5 sm:mt-8">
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
              <FooterGroup title={col.title}>
                <ul className="grid grid-cols-2 gap-x-4 sm:mt-5 sm:block sm:space-y-3">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      <Link href={l.href} className={link}>{l.label}</Link>
                    </li>
                  ))}
                </ul>
              </FooterGroup>
            </nav>
          ))}

          <FooterGroup title="Get in touch" className="sm:col-span-4 lg:col-span-3">
            <ul className="space-y-3 text-sm sm:mt-5 sm:space-y-5 sm:text-[15px]">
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
          </FooterGroup>
        </div>

        {/* where to find us */}
        <div className="grid gap-x-10 gap-y-10 border-ivory/10 max-sm:gap-y-0 sm:grid-cols-12 sm:border-t sm:py-12 lg:py-14">
          <FooterGroup title="Head office" className="sm:col-span-5 lg:col-span-4 lg:pr-8">
            <a
              href={headOfficeMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex max-w-xs gap-3 text-sm sm:mt-4 sm:text-[15px] leading-relaxed text-ivory/70 transition-colors duration-200 hover:text-ivory"
            >
              <MapPin aria-hidden className="mt-1 size-4 shrink-0 text-ivory/45 transition-colors group-hover:text-sage" strokeWidth={1.6} />
              <span className="underline-offset-4 group-hover:underline">
                {site.address}
                <span className="sr-only"> (opens Google Maps in a new tab)</span>
              </span>
            </a>
          </FooterGroup>
          <FooterGroup title="Our branches" className="sm:col-span-7 lg:col-span-8">
            {/* each centre opens its own Google Maps listing in a new tab */}
            <ul className="grid grid-cols-2 gap-x-4 text-sm sm:mt-4 sm:gap-x-8 sm:gap-y-2.5 sm:text-[15px] lg:grid-cols-3">
              {footerBranches.map((c) => (
                <li key={c.name}>
                  <a
                    href={c.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group inline-flex items-start gap-2 text-ivory/70 max-sm:py-1.5 transition-colors duration-200 hover:text-ivory"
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
          </FooterGroup>
        </div>

        {/* ways to pay, and the app */}
        <FooterTrust />

        {/* legal; below desktop width the right inset keeps the words clear of the floating chat button at the end of the page */}
        <div className="flex flex-col gap-1 border-t border-ivory/10 py-4 text-xs max-lg:pr-16 max-sm:min-h-20 max-sm:justify-center sm:gap-3 sm:py-8 sm:text-[13px] text-ivory/55 sm:flex-row sm:items-center sm:justify-between">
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
