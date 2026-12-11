import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentHubView } from "@/components/treatments/treatment-hub";
import { rejuvenativeTreatments } from "@/content/treatments/rejuvenative-treatments";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { treatmentHubJsonLd, treatmentHubMetadata } from "@/lib/treatment-seo";

/*
 * Static page, same address as on WordPress. Each treatment is a section reached by `#<id>`
 * (for example #ksheeradhara), so old links and the menu keep working. Copy lives in
 * src/content/treatments/rejuvenative-treatments.ts.
 */
export const metadata = treatmentHubMetadata(rejuvenativeTreatments, blogSeoSite);

export default function RejuvenativeTreatmentsDetailsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(treatmentHubJsonLd(rejuvenativeTreatments, blogSeoSite))} />
      <TreatmentHubView hub={rejuvenativeTreatments} sibling={{ slug: "special-ayurveda-treatments", title: "Special Treatments" }} />
    </>
  );
}
