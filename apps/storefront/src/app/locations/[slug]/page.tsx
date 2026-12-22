import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BranchPage } from "@/components/contact/branch-page";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { branchBySlug, branchPages } from "@/content/branches";
import { branchSeo, clinicJsonLd } from "@/content/locations";
import { site } from "@/content/site";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/* One page per branch, at the addresses Keva chose (/locations/ayurvedic-clinic-<place>). Built from content/branches.ts. */

export function generateStaticParams() {
  return branchPages.map((b) => ({ slug: b.slug! }));
}

export async function generateMetadata({ params }: PageProps<"/locations/[slug]">): Promise<Metadata> {
  const branch = branchBySlug((await params).slug);
  return branch ? pageMetadata(branchSeo(branch), blogSeoSite) : {};
}

/*
 * Every branch is known at build time, so every page is prerendered. `params` is awaited at the top of the page, not
 * inside Suspense, on purpose (as on /doctors/<slug>): an address with no branch behind it gets a real 404 status.
 */
export const instant = false;

export default async function BranchRoute({ params }: PageProps<"/locations/[slug]">) {
  const branch = branchBySlug((await params).slug);
  if (!branch) notFound();
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(branchSeo(branch), blogSeoSite))} />
      <JsonLd data={serializeJsonLd({ "@context": "https://schema.org", ...clinicJsonLd(branch, site.url) })} />
      <BranchPage branch={branch} />
    </>
  );
}
