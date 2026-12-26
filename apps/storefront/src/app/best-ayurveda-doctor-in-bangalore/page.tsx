import { BestDoctorPage } from "@/components/best-doctor/best-doctor-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { bestDoctorSeo } from "@/content/best-doctor";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(bestDoctorSeo, blogSeoSite);

/* "Best Ayurveda Doctor in Bangalore", at the original page's address. Copy lives in src/content/best-doctor.ts. */
export default function BestDoctorRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(bestDoctorSeo, blogSeoSite))} />
      <BestDoctorPage />
    </>
  );
}
