import { DiseaseIndexView } from "@/components/diseases/disease-index";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { diseasesSeo } from "@/content/diseases-index";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/* Every disease in one list, by category; each entry has an anchor (/diseases#<slug>) and links to its own page. Head tags mirror the original page. */
export const metadata = pageMetadata(diseasesSeo, blogSeoSite);

export default function DiseasesPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(diseasesSeo, blogSeoSite))} />
      <DiseaseIndexView />
    </>
  );
}
