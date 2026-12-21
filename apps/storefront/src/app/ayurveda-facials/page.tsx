import { FacialsPage } from "@/components/ayurveda-facials/facials-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { facialsSeo } from "@/content/ayurveda-facials";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(facialsSeo, blogSeoSite);

export default function AyurvedaFacialsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(facialsSeo, blogSeoSite))} />
      <FacialsPage />
    </>
  );
}
