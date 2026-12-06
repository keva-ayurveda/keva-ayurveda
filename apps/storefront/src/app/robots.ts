import type { MetadataRoute } from "next";
import { site } from "@/content/site";

/** /robots.txt: everything may be crawled, as on the WordPress site, and the sitemap is announced. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${site.url.replace(/\/+$/, "")}/sitemap.xml`,
  };
}
