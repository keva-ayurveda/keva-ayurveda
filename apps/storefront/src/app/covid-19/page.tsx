import { CovidPage } from "@/components/covid/covid-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { covidSeo } from "@/content/covid";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(covidSeo, blogSeoSite);

export default function Covid19Page() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(covidSeo, blogSeoSite))} />
      <CovidPage />
    </>
  );
}
