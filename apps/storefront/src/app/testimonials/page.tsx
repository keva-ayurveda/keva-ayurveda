import { HealingStoriesPage } from "@/components/testimonials/healing-stories-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { testimonialsSeo } from "@/content/legacy-page-seo";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/* Head tags mirror the live Testimonials page; the page itself is headed "Healing Stories". */
export const metadata = pageMetadata(testimonialsSeo, blogSeoSite);

/* Every speciality's stories on one page. Copy lives in src/content/testimonials.ts. */
export default function TestimonialsPage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(testimonialsSeo, blogSeoSite))} />
      <HealingStoriesPage />
    </>
  );
}
