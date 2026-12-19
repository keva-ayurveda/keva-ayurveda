import type { Metadata } from "next";
import { LegalHtmlPage, LegalPage } from "@/components/legal/legal-page";
import { disclaimerCompany, disclaimerIntro, disclaimerSections, disclaimerSignOff } from "@/content/disclaimer";
import { getAdminLegalPage } from "@/lib/legal";

const SLUG = "disclaimer";
const TITLE = "Disclaimer";
const description =
  "Keva Ayurveda's disclaimer: medical information, treatments and medicines, results, liability, insurance, and consent to be contacted.";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getAdminLegalPage(SLUG);
  return {
    title: page?.seoTitle || page?.title || TITLE,
    description: page?.seoDescription || description,
    alternates: { canonical: `/${SLUG}` },
  };
}

/*
 * The wording is edited in the admin: Content > Pages, the published page with the slug `disclaimer`.
 * Until that page exists (or if the API cannot be reached) the built-in wording in src/content/disclaimer.ts shows.
 */
export default async function DisclaimerPage() {
  const page = await getAdminLegalPage(SLUG);
  if (page) return <LegalHtmlPage title={page.title} html={page.html} />;
  return (
    <LegalPage
      title={TITLE}
      sections={disclaimerSections}
      intro={
        <>
          <p className="font-semibold text-forest-900">{disclaimerCompany}</p>
          {disclaimerIntro.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </>
      }
      footer={
        <p className="border-t border-forest-900/12 pt-6 text-base leading-relaxed text-ink-soft">
          <span className="block font-semibold text-forest-900">{disclaimerSignOff[0]}</span>
          {disclaimerSignOff[1]}
        </p>
      }
    />
  );
}
