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

export default function HomePage() {
  return (
    <>
      <Hero />
      <Specialities />
      <WhyChoose />
      <Accreditations />
      <Doctors />
      <Essentials />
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
