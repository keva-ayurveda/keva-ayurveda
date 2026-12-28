import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Clock, MapPin, Navigation, Phone, Quote, Sprout, Star, UserRound } from "lucide-react";
import { Breadcrumbs } from "@/components/store/catalog/breadcrumbs";
import { Container } from "@/components/ui/container";
import { CtaLink } from "@/components/ui/cta-link";
import { SpecialityGrid } from "@/components/sections/home/speciality-grid";
import { branchPages, branchPath, type Branch } from "@/content/branches";
import { branchCopy as copy, branchPlace, branchTitle, contactCopy, contactSeo, directionsHref, formatAddress, mapEmbedSrc, streetViewEmbedSrc } from "@/content/locations";
import { bookingHref, site, tel } from "@/content/site";
import { branchWriteupCommon, branchWriteups } from "@/content/branch-writeups";
import { branchBanner, branchPhotos, branchPhotoSrc } from "@/content/branch-photos";
import { doctorProfiles } from "@/content/doctor-profiles";
import { doctors, specialities } from "@/content/home";
import { branchReviews } from "@/content/branch-reviews";
import { branchDoctors as branchDoctorList } from "@/content/branch-doctors";
import { BranchEnquiry } from "./branch-enquiry";
import { ReviewText } from "./review-text";

/*
 * A branch's own page (/locations/<slug>). The banner is a live Google map of the branch with the page's heading and
 * the two things to do next on a card over its right side (desktop; Google's own info box sits top left) or under it
 * (phones and tablets). Then the address, landmark
 * and hours beside the phone numbers, the branch's photos (when it has any), a write-up beside the doctors who consult
 * there, Google reviews of the branch, patients' words about those doctors, what Keva treats, the other branches, the
 * map (when it is not the banner) and, last, the enquiry form.
 * Everything particular to the branch comes from content/branches.ts; nothing here is written per branch.
 */
export function BranchPage({ branch: b }: { branch: Branch }) {
  const title = branchTitle(b);
  const others = branchPages.filter((o) => o.id !== b.id);
  // The banner: a 360° street view of the door when the branch has one checked; otherwise one of its photos; otherwise the map.
  const streetView = streetViewEmbedSrc(b);
  const bannerPhoto = streetView ? undefined : branchBanner(b.id);
  const mapIsBanner = !streetView && !bannerPhoto;
  const writeup = branchWriteups[b.id];
  // Keva's own photos of the branch (content/branch-photos.ts): two to four, one row from lg.
  const photos = branchPhotos[b.id] ?? [];
  const photoCols = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4" }[photos.length] ?? "lg:grid-cols-4";
  // The doctors who consult here (content/branch-doctors.ts): those with a profile in full, the others by name only.
  const listed = branchDoctorList[b.id] ?? [];
  const branchDoctors = listed.flatMap((d) => (typeof d === "string" ? doctors.filter((doc) => doc.slug === d) : []));
  const visitingDoctors = listed.flatMap((d) => (typeof d === "string" ? [] : [d]));
  const hasDoctors = branchDoctors.length + visitingDoctors.length > 0;
  const google = branchReviews[b.id];
  // What patients wrote about the doctors here (their profiles' reviews): up to three, taking turns between doctors.
  const perDoctor = branchDoctors.map((d) => (doctorProfiles[d.slug]?.reviews ?? []).map((r) => ({ ...r, doctor: d })));
  const doctorReviews = Array.from({ length: 3 }, (_, round) => perDoctor.flatMap((list) => (list[round] ? [list[round]] : [])))
    .flat()
    .slice(0, 3);
  const facts = [
    { icon: MapPin, label: copy.facts.address, value: formatAddress(b) },
    ...(b.landmark ? [{ icon: Navigation, label: copy.facts.landmark, value: b.landmark }] : []),
    { icon: Clock, label: copy.facts.hours, value: site.hours },
  ];

  return (
    <>
      <Container className="pt-5 lg:pt-6">
        <Breadcrumbs
          items={[
            { name: "Home", href: "/" },
            { name: contactSeo.title, href: contactSeo.path },
            { name: branchPlace(b), href: branchPath(b) },
          ]}
        />
      </Container>

      {/* banner: the 360° street view, a photo of the branch, or the live map. Google's embed asks for two fingers (phones) or Ctrl + scroll (desktop) to move it, so it never traps the page's scroll. */}
      <section aria-labelledby="branch-title" className="relative mt-4">
        <div className="relative h-64 w-full overflow-hidden bg-sage-100 sm:h-80 lg:h-[30rem]">
          {bannerPhoto ? (
            <Image src={branchPhotoSrc(b.id, bannerPhoto)} alt={bannerPhoto.alt} fill priority sizes="100vw" className="object-cover" />
          ) : (
            <iframe
              src={streetView ?? mapEmbedSrc(b)}
              title={streetView ? copy.streetViewTitle(b.name) : copy.mapTitle(b.name)}
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
              className="absolute inset-0 size-full border-0"
            />
          )}
        </div>
        <Container className="relative lg:pointer-events-none lg:absolute lg:inset-0 lg:flex lg:items-center lg:justify-end">
          <div className="pointer-events-auto relative -mt-10 rounded-3xl border border-forest-900/10 bg-ivory p-5 shadow-lift sm:p-6 lg:mt-0 lg:w-full lg:max-w-[17.5rem] xl:max-w-[19rem]">
            <p className="flex flex-wrap items-center gap-2 text-[0.6875rem] font-medium uppercase tracking-[0.2em] text-gold-700">
              {copy.eyebrow}
              {b.headOffice && (
                <span className="rounded-full bg-sage-100 px-2.5 py-0.5 text-xs font-semibold normal-case tracking-normal text-forest-900">
                  {contactCopy.headOffice}
                </span>
              )}
            </p>
            <h1 id="branch-title" className="mt-2 text-balance text-2xl font-semibold leading-tight text-forest-900 sm:text-[1.75rem]">
              {title}
            </h1>
            {b.opened && (
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-sage/40 px-3 py-1 text-xs font-medium text-forest-950">
                <Sprout aria-hidden className="size-3.5" strokeWidth={1.75} />
                {copy.since(b.opened)}
              </p>
            )}
            <div className="mt-4 flex flex-col gap-2.5 sm:flex-row lg:flex-col">
              <CtaLink href={`${bookingHref}?from=branch-page`} className="min-h-11 w-full sm:w-auto lg:w-full">
                {copy.book}
              </CtaLink>
              <a
                href={directionsHref(b)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-forest-900/25 px-6 text-sm font-semibold tracking-wide text-forest-900 transition-colors duration-300 hover:bg-sage focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
              >
                <Navigation aria-hidden className="size-4" />
                {copy.directions}
                <span className="sr-only"> to {b.name} (opens Google Maps in a new tab)</span>
              </a>
            </div>
          </div>
        </Container>
      </section>

      {/* the address, landmark and hours, beside the numbers to call */}
      <section aria-labelledby="branch-details-title" className="py-8 sm:py-10 lg:py-14">
        <Container>
          <h2 id="branch-details-title" className="sr-only">{copy.details}</h2>
          {/* one card: the facts on the left, the numbers to call on the right (below them on phones) */}
          <div className="grid overflow-hidden rounded-3xl border border-forest-900/10 bg-white/80 shadow-soft lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <dl className="px-5 py-2 sm:px-7 sm:py-3">
              {facts.map(({ icon: FactIcon, label, value }) => (
                <div key={label} className="flex gap-4 py-3 sm:py-4">
                  <FactIcon aria-hidden className="mt-0.5 size-7 shrink-0 text-gold-500" strokeWidth={1.5} />
                  <div className="min-w-0">
                    <dt className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{label}</dt>
                    <dd className="mt-1 text-pretty text-base leading-relaxed text-forest-900 sm:text-lg">
                      {label === copy.facts.address ? (
                        // two lines: the street, then city, state and PIN
                        <address className="not-italic">
                          {b.street},
                          <br />
                          {`${b.city}, ${b.state}\u00a0–\u00a0${b.pin}`}
                        </address>
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                </div>
              ))}
            </dl>

            {/* the numbers, after a grey rule (above them on phones, beside them from lg) */}
            <div className="mx-5 border-t border-gray-200 py-5 sm:mx-7 lg:mx-0 lg:my-6 lg:border-t-0 lg:border-l lg:px-7 lg:py-0">
              <ul aria-label={`Call ${site.name} ${b.name}`} className="space-y-2">
                {b.phones.map((p) => (
                  <li key={p}>
                    <a
                      href={tel(p)}
                      className="flex min-h-12 items-center gap-3 rounded-2xl border border-forest-900/10 bg-white px-4 text-lg font-semibold tabular-nums text-forest-900 transition-colors duration-200 hover:border-sage hover:bg-sage/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
                    >
                      <Phone aria-hidden className="size-4 text-gold-700" />
                      {p}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

        </Container>
      </section>

      {/* Photos of the branch: two a row on phones (the first full width when there are three), one row from lg */}
      {photos.length > 0 && (
        <section aria-labelledby="branch-photos-title" className="pb-9 sm:pb-12 lg:pb-16">
          <Container>
            <h2 id="branch-photos-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
              {copy.photos}
            </h2>
            <ul className={`mt-6 grid grid-cols-2 gap-3 sm:gap-4 ${photoCols}`}>
              {photos.map((p, i) => (
                <li
                  key={p.file}
                  className={`relative aspect-[4/3] overflow-hidden rounded-2xl border border-forest-900/10 bg-sage-100 shadow-soft sm:rounded-3xl ${
                    photos.length === 3 && i === 0 ? "col-span-2 lg:col-span-1" : ""
                  }`}
                >
                  <Image
                    src={branchPhotoSrc(b.id, p)}
                    alt={p.alt}
                    fill
                    sizes={`(min-width: 1024px) ${Math.round(100 / photos.length)}vw, ${photos.length === 3 && i === 0 ? "100vw" : "50vw"}`}
                    className="object-cover"
                  />
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* About this clinic (content/branch-writeups.ts), beside the doctors who consult here */}
      {writeup && (
        <section aria-labelledby="branch-about-title" className="pb-9 sm:pb-12 lg:pb-16">
          <Container>
            <div className={`grid gap-8 ${hasDoctors ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-12" : ""}`}>
              <div className="max-w-3xl">
                <h2 id="branch-about-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
                  {writeup.title}
                </h2>
                <div className="mt-4 space-y-4 text-base leading-relaxed text-ink-soft sm:text-lg">
                  {[...writeup.body, branchWriteupCommon].map((para) => (
                    <p key={para}>{para}</p>
                  ))}
                </div>
                {writeup.nearby && writeup.nearby.length > 1 && (
                  <div className="mt-6">
                    <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{copy.nearby}</h3>
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {writeup.nearby.map((area) => (
                        <li key={area} className="rounded-full border border-forest-900/10 bg-white/75 px-3.5 py-1.5 text-sm text-forest-900">
                          {area}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {hasDoctors && (
                <div className="self-start rounded-3xl border border-forest-900/10 bg-white/80 p-5 shadow-soft sm:p-6">
                  <h3 className="text-xs font-medium uppercase tracking-[0.14em] text-ink-soft">{copy.doctors}</h3>
                  <ul className="mt-4 space-y-3">
                    {branchDoctors.map((d) => (
                      <li key={d.slug}>
                        <Link
                          href={`/doctors/${d.slug}`}
                          className="group flex min-h-16 cursor-pointer items-center gap-4 rounded-2xl p-2 transition-colors duration-200 hover:bg-sage/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-forest-900"
                        >
                          <span className="relative size-14 shrink-0 overflow-hidden rounded-full bg-sage-100">
                            <Image src={d.photo} alt="" fill sizes="3.5rem" className="object-cover object-top" />
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold text-forest-900 group-hover:underline">{d.name}</span>
                            <span className="block text-sm text-ink-soft">{d.role}</span>
                          </span>
                          <ArrowUpRight aria-hidden className="ml-auto size-4 shrink-0 text-gold-700" />
                        </Link>
                      </li>
                    ))}
                    {visitingDoctors.map((d) => (
                      <li key={d.name} className="flex min-h-16 items-center gap-4 p-2">
                        <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-full bg-sage-100 text-forest-900">
                          <UserRound className="size-6" strokeWidth={1.5} />
                        </span>
                        <span className="font-semibold text-forest-900">{d.name}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </Container>
        </section>
      )}

      {/* Google reviews of this branch (content/branch-reviews.ts), in the reviewers' own words */}
      {google && (
        <section aria-labelledby="branch-reviews-title" className="pb-9 sm:pb-12 lg:pb-16">
          <Container>
            <h2 id="branch-reviews-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
              {copy.reviews.title(branchPlace(b))}
            </h2>
            <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-ink-soft sm:text-lg">
              <Image src="/logos/google-g.svg" alt="" width={20} height={20} />
              {copy.reviews.rating(google.rating, google.count)}
            </p>
            <ul className={`mt-6 grid gap-4 sm:gap-5 ${google.reviews.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
              {google.reviews.map((r) => (
                <li key={r.name} className="grid">
                  <figure className="flex flex-col rounded-3xl border border-forest-900/10 bg-white/80 p-5 shadow-soft sm:p-6">
                    <span role="img" aria-label={copy.reviews.stars(r.stars)} className="flex gap-0.5">
                      {Array.from({ length: 5 }, (_, i) => (
                        <Star key={i} aria-hidden className={`size-4 ${i < r.stars ? "fill-amber-400 text-amber-400" : "text-forest-900/20"}`} />
                      ))}
                    </span>
                    <ReviewText text={r.text} more={copy.reviews.more} less={copy.reviews.less} />
                    <figcaption className="mt-auto pt-4">
                      <span className="block font-semibold text-forest-900">{r.name}</span>
                      <span className="block text-sm text-ink-soft">{copy.reviews.source}</span>
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
            <a
              href={directionsHref(b)}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-700 underline underline-offset-4"
            >
              {copy.reviews.all}
              <ArrowUpRight aria-hidden className="size-4" />
              <span className="sr-only"> (opens Google Maps in a new tab)</span>
            </a>
          </Container>
        </section>
      )}

      {/* What patients wrote about the doctors who consult here (their profiles' reviews) */}
      {doctorReviews.length > 0 && (
        <section aria-labelledby="branch-doctor-reviews-title" className="pb-9 sm:pb-12 lg:pb-16">
          <Container>
            <h2 id="branch-doctor-reviews-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
              {copy.doctorReviews.title}
            </h2>
            <ul className={`mt-6 grid gap-4 sm:gap-5 ${doctorReviews.length > 2 ? "lg:grid-cols-3" : "md:grid-cols-2"}`}>
              {doctorReviews.map((r) => (
                <li key={r.text.slice(0, 40)} className="grid">
                  <figure className="flex flex-col rounded-3xl border border-forest-900/10 bg-white/80 p-5 shadow-soft sm:p-6">
                    <Quote aria-hidden className="size-7 text-gold-500" strokeWidth={1.4} />
                    <ReviewText text={r.text} more={copy.reviews.more} less={copy.reviews.less} />
                    <figcaption className="mt-auto pt-4">
                      <span className="block font-semibold text-forest-900">{r.by}</span>
                      <Link
                        href={`/doctors/${r.doctor.slug}`}
                        className="inline-flex min-h-11 items-center text-sm font-semibold text-gold-700 underline underline-offset-4"
                      >
                        {copy.doctorReviews.about(r.doctor.name)}
                      </Link>
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </Container>
        </section>
      )}

      {/* What Keva treats: the site's specialities, each linking to its page */}
      <section aria-labelledby="branch-specialities-title" className="bg-sage/25 py-9 sm:py-12 lg:py-16">
        <Container>
          <h2 id="branch-specialities-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
            {copy.specialities.title}
          </h2>
          <p className="mt-3 max-w-3xl text-base leading-relaxed text-ink-soft sm:text-lg">{copy.specialities.text}</p>
          <SpecialityGrid items={specialities} compact />
        </Container>
      </section>

      {/* The other branches */}
      <section aria-labelledby="branch-others-title" className="py-9 sm:py-12 lg:py-16">
        <Container>
          <h2 id="branch-others-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
            {copy.others.title}
          </h2>
          <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {others.map((o) => (
              <li key={o.id}>
                <Link
                  href={branchPath(o)}
                  className="group flex h-full min-h-16 cursor-pointer items-center gap-3 rounded-2xl border border-forest-900/10 bg-white/75 px-4 py-3 shadow-soft transition-colors duration-200 hover:border-sage"
                >
                  <MapPin aria-hidden className="size-5 shrink-0 text-gold-700" strokeWidth={1.75} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg leading-snug text-forest-900">{branchPlace(o)}</span>
                    <span className="block text-sm text-ink-soft">
                      {o.city}, {o.state}
                    </span>
                  </span>
                  <ArrowUpRight aria-hidden className="size-4 shrink-0 text-gold-700 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </Link>
              </li>
            ))}
          </ul>
          <Link href={contactSeo.path} className="mt-6 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-gold-700 underline underline-offset-4">
            {copy.others.all}
            <ArrowUpRight aria-hidden className="size-4" />
          </Link>
        </Container>
      </section>


      {/* with the street view or a photo as the banner, the map sits last, just above the footer */}
      {!mapIsBanner && (
        <section aria-labelledby="branch-map-title" className="py-9 sm:py-12 lg:py-16">
          <Container>
            <h2 id="branch-map-title" className="text-2xl text-forest-900 sm:text-3xl lg:text-4xl">
              {copy.findUs}
            </h2>
            <div className="relative mt-6 h-72 overflow-hidden rounded-3xl border border-forest-900/10 bg-sage-100 shadow-soft sm:h-96">
              <iframe
                src={mapEmbedSrc(b)}
                title={copy.mapTitle(b.name)}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                allowFullScreen
                className="absolute inset-0 size-full border-0"
              />
            </div>
          </Container>
        </section>
      )}

      {/* the enquiry form, last on the page, starting on this branch */}
      <BranchEnquiry
        clinic={b.booking ? b.label : ""}
        title={copy.enquiry.title(branchPlace(b))}
        whatsappMessage={copy.enquiry.whatsapp(`${site.name} ${branchPlace(b)}`)}
      />
    </>
  );
}
