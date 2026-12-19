import type { Metadata } from "next";
import { LegalHtmlPage, LegalPage } from "@/components/legal/legal-page";
import { termsSections } from "@/content/terms";
import { getAdminLegalPage } from "@/lib/legal";

const SLUG = "terms-privacy-policy";
const TITLE = "Terms & Privacy Policy";
const description =
  "Keva Ayurveda's terms and conditions, refund and cancellation policy, privacy policy, online payment security and cookies.";

export async function generateMetadata(): Promise<Metadata> {
  const page = await getAdminLegalPage(SLUG);
  return {
    title: page?.seoTitle || page?.title || TITLE,
    description: page?.seoDescription || description,
    alternates: { canonical: `/${SLUG}` },
  };
}

/*
 * The wording is edited in the admin: Content > Pages, the published page with the slug `terms-privacy-policy`.
 * Until that page exists (or if the API cannot be reached) the built-in wording in src/content/terms.ts shows.
 */
export default async function TermsPage() {
  const page = await getAdminLegalPage(SLUG);
  if (page) return <LegalHtmlPage title={page.title} html={page.html} />;
  return <LegalPage title={TITLE} sections={termsSections} />;
}
