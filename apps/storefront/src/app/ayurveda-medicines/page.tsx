import { MedicinesPage } from "@/components/medicines/medicines-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { medicinesSeo } from "@/content/medicines";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(medicinesSeo, blogSeoSite);

export default function AyurvedaMedicinesRoute() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(medicinesSeo, blogSeoSite))} />
      <MedicinesPage />
    </>
  );
}
