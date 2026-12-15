import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/legal-page";
import { disclaimerCompany, disclaimerIntro, disclaimerSections, disclaimerSignOff } from "@/content/disclaimer";

const description =
  "Keva Ayurveda's disclaimer: medical information, treatments and medicines, results, liability, insurance, and consent to be contacted.";

export const metadata: Metadata = {
  title: "Disclaimer",
  description,
  alternates: { canonical: "/disclaimer" },
};

/* The copy lives in src/content/disclaimer.ts. */
export default function DisclaimerPage() {
  return (
    <LegalPage
      title="Disclaimer"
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
