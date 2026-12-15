import type { DoctorProfile } from "@/content/doctor-profiles";
import type { Doctor } from "@/types";

/*
 * Head tags and structured data for a doctor's page (/doctors/<slug>). Pure functions: the page passes the doctor,
 * the long profile (when the doctor has one) and the site address in. The questions in the FAQPage data are the same
 * array the page prints.
 */

/** "<name>: <headline>" from the doctor's profile; the name alone without one. */
export const doctorTitle = (d: Doctor, profile?: DoctorProfile) => (profile ? `${d.name}: ${profile.headline}` : d.name);

/** The opening of the doctor's introduction, cut at a sentence end to fit a search result (about 160 characters). */
export function doctorDescription(d: Doctor, max = 160) {
  const text = d.about[0] ?? `${d.name}, ${d.role} at Keva Ayurveda.`;
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const stop = cut.lastIndexOf(". ");
  if (stop > 60) return cut.slice(0, stop + 1);
  return `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

/** A Physician for the doctor, plus a FAQPage when the profile has questions. */
export function doctorJsonLd(d: Doctor, profile: DoctorProfile | undefined, siteUrl: string) {
  const origin = siteUrl.replace(/\/+$/, "");
  const url = `${origin}/doctors/${d.slug}`;
  const physician = {
    "@type": "Physician",
    "@id": `${url}#physician`,
    name: d.name,
    url,
    image: `${origin}${d.photo}`,
    jobTitle: d.role,
    description: doctorDescription(d, 300),
    ...(profile ? { medicalSpecialty: profile.expertise.groups.map((g) => g.title) } : {}),
    ...(profile?.awards ? { award: profile.awards.items.map((a) => a.replace(/\.$/, "")) } : {}),
    parentOrganization: { "@id": `${origin}/#organization` },
  };
  const faq = profile?.faqs.length
    ? {
        "@type": "FAQPage",
        "@id": `${url}#faq`,
        mainEntity: profile.faqs.map((f) => ({
          "@type": "Question",
          name: f.q,
          acceptedAnswer: { "@type": "Answer", text: f.a.flat().join(" ") },
        })),
      }
    : null;
  return { "@context": "https://schema.org", "@graph": faq ? [physician, faq] : [physician] };
}
