import { LocationsPage } from "@/components/contact/locations-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { contactSeo, locationsJsonLd } from "@/content/locations";
import { site } from "@/content/site";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

export const metadata = pageMetadata(contactSeo, blogSeoSite);

export default function ContactUsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(contactSeo, blogSeoSite))} />
      <JsonLd data={serializeJsonLd(locationsJsonLd(site.url))} />
      <LocationsPage />
    </>
  );
}
