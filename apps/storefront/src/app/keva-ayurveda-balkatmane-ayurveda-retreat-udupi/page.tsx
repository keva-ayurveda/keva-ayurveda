import { RetreatPage } from "@/components/retreat/retreat-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { retreatSeo } from "@/content/retreat";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(retreatSeo, blogSeoSite);

export default function BalkatmaneRetreatPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(retreatSeo, blogSeoSite))} />
      <RetreatPage />
    </>
  );
}
