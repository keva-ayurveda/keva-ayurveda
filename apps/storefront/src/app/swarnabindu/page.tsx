import { JsonLd } from "@/components/store/catalog/product-notes";
import { SwarnabinduPage } from "@/components/swarnabindu/swarnabindu-page";
import { swarnabinduSeo } from "@/content/swarnabindu";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";
import { getSwarnabinduDates } from "@/lib/swarnabindu";

export const metadata = pageMetadata(swarnabinduSeo, blogSeoSite);

export default async function SwarnabinduRoute() {
  // the year's dates and poster: from the admin (Content > Swarnabindu), else built in
  const year = await getSwarnabinduDates();
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(swarnabinduSeo, blogSeoSite))} />
      <SwarnabinduPage year={year} />
    </>
  );
}
