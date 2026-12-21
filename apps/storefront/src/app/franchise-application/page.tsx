import { FranchiseApplicationPage } from "@/components/franchise/franchise-application-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { franchiseApplicationSeo } from "@/content/franchise-application";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(franchiseApplicationSeo, blogSeoSite);

export default function FranchiseApplicationRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(franchiseApplicationSeo, blogSeoSite))} />
      <FranchiseApplicationPage />
    </>
  );
}
