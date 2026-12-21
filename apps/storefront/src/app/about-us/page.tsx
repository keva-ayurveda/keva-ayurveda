import { About } from "@/components/sections/home/about";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { aboutSeo } from "@/content/legacy-page-seo";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/* Head tags mirror the live About us page (title, canonical, breadcrumb). */
export const metadata = pageMetadata(aboutSeo, blogSeoSite);

export default function AboutUsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(aboutSeo, blogSeoSite))} />
      <About />
    </>
  );
}
