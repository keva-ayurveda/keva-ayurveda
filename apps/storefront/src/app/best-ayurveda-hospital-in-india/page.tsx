import { IntegratedCarePage } from "@/components/integrated-care/integrated-care-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { integratedCareSeo } from "@/content/integrated-care";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(integratedCareSeo, blogSeoSite);

/* Holistic Care, at the original page's address. Copy lives in src/content/integrated-care.ts. */
export default function HolisticCareRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(integratedCareSeo, blogSeoSite))} />
      <IntegratedCarePage />
    </>
  );
}
