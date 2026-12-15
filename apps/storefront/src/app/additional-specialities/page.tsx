import { AdditionalSpecialitiesView } from "@/components/diseases/disease-index";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { additionalSeo } from "@/content/diseases-index";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/*
 * The original Additional Specialities page, at its original address. Each condition keeps its anchor
 * (/additional-specialities#psoriasis and so on) and links to the disease page that now holds its text.
 * Head tags mirror the original page.
 */
export const metadata = pageMetadata(additionalSeo, blogSeoSite);

export default function AdditionalSpecialitiesPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(additionalSeo, blogSeoSite))} />
      <AdditionalSpecialitiesView />
    </>
  );
}
