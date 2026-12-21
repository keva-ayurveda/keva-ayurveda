import { HomeCarePage } from "@/components/home-care/home-care-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { homeCareSeo } from "@/content/home-care";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(homeCareSeo, blogSeoSite);

export default function HomeCareServicesPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(homeCareSeo, blogSeoSite))} />
      <HomeCarePage />
    </>
  );
}
