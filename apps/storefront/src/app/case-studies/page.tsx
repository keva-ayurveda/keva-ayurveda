import { CaseStudiesPage } from "@/components/case-studies/case-studies-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { caseStudiesSeo } from "@/content/case-studies";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(caseStudiesSeo, blogSeoSite);

export default function CaseStudiesRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(caseStudiesSeo, blogSeoSite))} />
      <CaseStudiesPage />
    </>
  );
}
