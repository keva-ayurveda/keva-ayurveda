import { cacheLife, cacheTag } from "next/cache";
import { sanitizeArticleHtml } from "@store/storefront-kit";
import { API_URL, storeApi } from "@/lib/store";

/*
 * Policy pages edited in the admin (Content > Pages). A published page whose slug matches the site address
 * (for example `terms-privacy-policy`) replaces the wording built into the site (src/content/terms.ts).
 * With no such page, no API address, or the API down, the reader returns null and the built-in wording shows,
 * so the policy page can never be empty.
 *
 * Cached like the blog: a change made in the admin shows within about 10 minutes.
 */

export type AdminLegalPage = {
  title: string;
  /** Sanitised HTML, safe to render. */
  html: string;
  seoTitle: string | null;
  seoDescription: string | null;
};

export async function getAdminLegalPage(slug: string): Promise<AdminLegalPage | null> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 86400 });
  cacheTag("legal", `legal:${slug}`);
  if (!API_URL) return null;
  try {
    const page = await storeApi.pages.get(slug);
    const html = page.body ? sanitizeArticleHtml(page.body).trim() : "";
    if (!html) return null;
    return { title: page.title, html, seoTitle: page.seoTitle, seoDescription: page.seoDescription };
  } catch {
    // Not found (no admin page yet) or the API is unreachable: use the built-in wording.
    return null;
  }
}
