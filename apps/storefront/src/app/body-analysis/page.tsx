import { BodyAnalysisPage } from "@/components/body-analysis/body-analysis-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { bodyAnalysisSeo } from "@/content/body-analysis";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(bodyAnalysisSeo, blogSeoSite);

export default function BodyAnalysisRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(bodyAnalysisSeo, blogSeoSite))} />
      <BodyAnalysisPage />
    </>
  );
}
