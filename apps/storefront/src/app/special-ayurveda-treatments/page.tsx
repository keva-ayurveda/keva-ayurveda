import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentHubView } from "@/components/treatments/treatment-hub";
import { specialTreatments } from "@/content/treatments/special-treatments";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { treatmentHubJsonLd, treatmentHubMetadata } from "@/lib/treatment-seo";

/*
 * Static page, same URL and anchor ids as the WordPress page it replaces. The copy lives in
 * src/content/treatments/special-treatments.ts. The sister page is linked by slug only, so this page
 * does not bundle its content.
 */
export const metadata = treatmentHubMetadata(specialTreatments, blogSeoSite);

export default function SpecialAyurvedaTreatmentsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(treatmentHubJsonLd(specialTreatments, blogSeoSite))} />
      <TreatmentHubView
        hub={specialTreatments}
        sibling={{ slug: "rejuvenative-treatments-details", title: "Rejuvenative Treatments Details" }}
      />
    </>
  );
}
