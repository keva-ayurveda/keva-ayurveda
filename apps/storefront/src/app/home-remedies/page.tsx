import { HomeRemediesPage } from "@/components/home-remedies/home-remedies-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { homeRemediesSeo } from "@/content/home-remedies";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(homeRemediesSeo, blogSeoSite);

export default function HomeRemediesRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(homeRemediesSeo, blogSeoSite))} />
      <HomeRemediesPage />
    </>
  );
}
