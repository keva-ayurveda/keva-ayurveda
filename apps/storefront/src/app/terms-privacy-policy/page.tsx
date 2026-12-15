import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { termsSections } from "@/content/terms";

const description =
  "Keva Ayurveda's terms and conditions, refund and cancellation policy, privacy policy, online payment security and cookies.";

export const metadata: Metadata = {
  title: "Terms & Privacy Policy",
  description,
  alternates: { canonical: "/terms-privacy-policy" },
};

/* The copy lives in src/content/terms.ts. */
export default function TermsPage() {
  return <LegalPage title="Terms & Privacy Policy" sections={termsSections} />;
}
