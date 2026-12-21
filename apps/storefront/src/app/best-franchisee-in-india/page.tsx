import { FranchisePage } from "@/components/franchise/franchise-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { franchiseSeo } from "@/content/franchise";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(franchiseSeo, blogSeoSite);

export default function BestFranchiseeInIndiaPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(franchiseSeo, blogSeoSite))} />
      <FranchisePage />
    </>
  );
}
