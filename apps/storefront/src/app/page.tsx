import { Suspense } from "react";
import { Hero } from "@/components/sections/home/hero";
import { Specialities } from "@/components/sections/home/specialities";
import { WhyChoose } from "@/components/sections/home/why-choose";
import { Accreditations } from "@/components/sections/home/accreditations";
import { Essentials } from "@/components/sections/home/essentials";
import { StoreTeaser, StoreTeaserFallback } from "@/components/sections/home/store-teaser";
import { Testimonials } from "@/components/sections/home/testimonials";
import { Faq } from "@/components/sections/home/faq";
import { Doctors } from "@/components/sections/home/doctors";
import { InsuranceBanner } from "@/components/sections/home/insurance-banner";
import type { Metadata } from "next";
import { JsonLd } from "@/components/store/catalog/product-notes";
import { essentials } from "@/content/home";
import { homeSeo } from "@/content/legacy-page-seo";
import { blogSeoSite } from "@/lib/blog";
import { serializeJsonLd } from "@/lib/blog-seo";
import { pageJsonLd, pageMetadata } from "@/lib/page-seo";

/* The live home page's title, canonical and Yoast graph (WebPage, BreadcrumbList, WebSite, Organization). */
const base = pageMetadata(homeSeo, blogSeoSite);
export const metadata: Metadata = { ...base, openGraph: { ...base.openGraph, type: "website" } };

export default function HomePage() {
  return (
    <>
      <JsonLd data={serializeJsonLd(pageJsonLd(homeSeo, blogSeoSite))} />
      <Hero />
      <Specialities />
      <WhyChoose />
      <Accreditations />
      <Doctors />
      <InsuranceBanner from="home" />
      <Essentials items={essentials} />
      {/*
       * The teaser reads the shop's categories. They are cached, so they are normally part of the prerendered
       * page; when the cache is cold the rest of the page no longer waits for them.
       */}
      <Suspense fallback={<StoreTeaserFallback />}>
        <StoreTeaser />
      </Suspense>
      <Testimonials />
      <Faq />
    </>
  );
}
