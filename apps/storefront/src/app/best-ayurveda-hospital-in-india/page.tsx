import type { Metadata } from "next";
import { IntegratedCarePage } from "@/components/integrated-care/integrated-care-page";
import { integratedCare } from "@/content/integrated-care";

export const metadata: Metadata = {
  title: integratedCare.metaTitle,
  description: integratedCare.metaDescription,
  alternates: { canonical: integratedCare.path },
};

/* Copy lives in src/content/integrated-care.ts. The old address, /best-ayurveda-hospital-in-india, redirects here. */
export default function HolisticCareRoute() {
  return <IntegratedCarePage />;
}
