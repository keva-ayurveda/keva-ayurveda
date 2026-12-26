import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BriefcaseMedical, GraduationCap, Phone } from "lucide-react";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { body, DoctorProfileSections } from "@/components/doctors/doctor-profile";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { getDoctorProfile, profileSpecialities } from "@/content/doctor-profiles";
import { doctors } from "@/content/home";
import { bookingHref, site, tel } from "@/content/site";
import { serializeJsonLd } from "@/lib/blog-seo";
import { doctorDescription, doctorJsonLd, doctorTitle } from "@/lib/doctor-seo";

export function generateStaticParams() {
  return doctors.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageProps<"/doctors/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const d = doctors.find((x) => x.slug === slug);
  if (!d) return {};
  const profile = getDoctorProfile(d.slug);
  return {
    title: doctorTitle(d, profile),
    description: doctorDescription(d),
    ...(profile ? { keywords: profile.keywords } : {}),
    alternates: { canonical: `${site.url.replace(/\/+$/, "")}/doctors/${d.slug}` },
  };
}

/*
 * Every doctor is known at build time, so every profile is prerendered. `params` is awaited at the top of the page,
 * not inside Suspense, on purpose (as on /blog/<slug>): the whole profile is in the first HTML response, and an
 * address with no doctor behind it (a removed doctor, a typo) gets a real 404 status instead of a 200 that says
 * "not found". `instant = false` tells Next this is intended, so the dev overlay stops reporting it.
 */
export const instant = false;

export default async function DoctorPage({ params }: PageProps<"/doctors/[slug]">) {
  const { slug } = await params;
  const d = doctors.find((x) => x.slug === slug);
  if (!d) notFound();
  const profile = getDoctorProfile(d.slug);
  // the specialities appear once, as tags built from the "Specialist in…" sentence of the doctor's profile
  const specialities = profile ? profileSpecialities(profile) : [];

  return (
    <>
    <JsonLd data={serializeJsonLd(doctorJsonLd(d, profile, site.url))} />
    {/* profile card: a portrait on the left with name, designation, specialities and the two actions to its right; the introduction below them */}
    <section className="pb-8 pt-8 sm:pb-12 lg:pt-10">
      <Container>
        <Link href="/doctors" className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-forest-900 hover:text-gold-700">
          <ArrowLeft aria-hidden className="size-4" /> All doctors
        </Link>

        <div className="mt-4 grid grid-cols-[7.5rem_1fr] overflow-hidden rounded-3xl border border-forest-900/10 bg-white/75 shadow-soft sm:grid-cols-[13rem_1fr] lg:grid-cols-[16rem_1fr]">
          {/* the portrait has no frame of its own: it fills the card's left side, top to bottom */}
          <div className="relative min-h-40 self-stretch sm:row-span-2">
            <Image src={d.cutout ?? d.photo} alt={`Portrait of ${d.name}`} fill priority sizes="(min-width:1024px) 16rem, (min-width:640px) 13rem, 7.5rem" className="object-cover object-top" />
          </div>

          <div className="self-center py-5 pl-4 pr-5 sm:self-start sm:px-8 sm:pb-0 sm:pt-8">
            {/* the designation sits to the right of the name, and drops under it when the two do not fit on one line */}
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1.5">
              <h1 className="font-display text-2xl font-semibold leading-tight text-forest-900 sm:text-4xl">{d.name}</h1>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{d.role}</p>
            </div>
            {(d.credentials || d.experience) && (
              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem] text-forest-900/85 sm:text-base">
                {d.credentials && (
                  <div className="flex items-center gap-2">
                    <GraduationCap aria-hidden className="size-5 shrink-0 text-forest-900" strokeWidth={1.5} />
                    <dt className="sr-only">Qualifications</dt><dd>{d.credentials}</dd>
                  </div>
                )}
                {d.experience && (
                  <div className="flex items-center gap-2">
                    <BriefcaseMedical aria-hidden className="size-5 shrink-0 text-forest-900" strokeWidth={1.5} />
                    <dt className="sr-only">Experience</dt><dd>{d.experience} experience</dd>
                  </div>
                )}
              </dl>
            )}
          </div>

          <div className="col-span-2 border-t border-forest-900/10 p-5 sm:col-span-1 sm:col-start-2 sm:border-0 sm:px-8 sm:pb-8 sm:pt-5">
            {specialities.length > 0 && (
              <>
                <ul aria-label="Specialities" className="flex flex-wrap gap-2">
                  {specialities.map((a) => (
                    <li key={a} className="rounded-full border border-forest-900/15 bg-white/70 px-3.5 py-1 text-sm text-forest-900">{a}</li>
                  ))}
                </ul>
              </>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <CtaLink href={`${bookingHref}?from=doctor`}>Make an appointment</CtaLink>
              <CtaLink href={tel(site.phone.consult)} variant="outline" arrow={false}>
                <Phone aria-hidden className="size-4" /> Call now
              </CtaLink>
            </div>
          </div>

          {/* about: inside the same card, under the portrait row, from the card's left edge */}
          <div className="col-span-2 border-t border-forest-900/10 p-5 sm:p-8">
            <div className="space-y-4">
              {d.about.map((p) => (
                <p key={p.slice(0, 30)} className={body}>{p}</p>
              ))}
            </div>
          </div>
        </div>
      </Container>
    </section>

    {profile && <DoctorProfileSections doctor={d} profile={profile} />}
    </>
  );
}
