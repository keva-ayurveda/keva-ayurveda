import { JsonLd } from "@/components/store/catalog/product-notes";
import { SwarnabinduPage } from "@/components/swarnabindu/swarnabindu-page";
import { swarnabinduSeo } from "@/content/swarnabindu";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(swarnabinduSeo, blogSeoSite);

export default function SwarnabinduRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(swarnabinduSeo, blogSeoSite))} />
      <SwarnabinduPage />
    </>
  );
}
