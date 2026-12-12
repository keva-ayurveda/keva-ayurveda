import { InsurancePage } from "@/components/insurance/insurance-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { insuranceSeo } from "@/content/insurance";
import { blogSeoSite } from "@/lib/blog";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";
import { serializeJsonLd } from "@/lib/blog-seo";

export const metadata = pageMetadata(insuranceSeo, blogSeoSite);

export default function MedicalInsurancePage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(insuranceSeo, blogSeoSite))} />
      <InsurancePage />
    </>
  );
}
