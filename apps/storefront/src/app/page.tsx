import { Hero } from "@/components/sections/home/hero";
import { Specialities } from "@/components/sections/home/specialities";
import { WhyChoose } from "@/components/sections/home/why-choose";
import { Accreditations } from "@/components/sections/home/accreditations";
import { Essentials } from "@/components/sections/home/essentials";
import { StoreTeaser } from "@/components/sections/home/store-teaser";
import { Testimonials } from "@/components/sections/home/testimonials";
import { Associations } from "@/components/sections/home/associations";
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
      <StoreTeaser />
      <Testimonials />
      <Associations />
      <Faq />
    </>
  );
}
