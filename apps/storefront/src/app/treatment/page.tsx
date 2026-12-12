import { JsonLd } from "@/components/store/catalog/product-notes";
import { TreatmentIndexView } from "@/components/treatments/treatment-index";
import { allTreatments } from "@/content/treatments";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { treatmentIndexJsonLd, treatmentIndexMetadata } from "@/lib/treatment-seo";

/* Every treatment in one list; each links to its own page, /treatment/<id>. Copy lives in src/content/treatments. */
export const metadata = treatmentIndexMetadata(blogSeoSite);

export default function TreatmentsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(treatmentIndexJsonLd(blogSeoSite))} />
      <TreatmentIndexView treatments={allTreatments} heroImage="/treatments/hero/index.webp" />
    </>
  );
}
