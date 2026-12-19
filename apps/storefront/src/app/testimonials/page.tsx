import type { Metadata } from "next";
import { HealingStoriesPage } from "@/components/testimonials/healing-stories-page";

export const metadata: Metadata = {
  title: "Healing Stories",
  description: "Patient testimonials for Keva Ayurveda by speciality: weight management, spine and joint care, skin, hair, Panchakarma and more.",
  alternates: { canonical: "/testimonials" },
};

/* Every speciality's stories on one page. Copy lives in src/content/testimonials.ts. */
export default function TestimonialsPage() {
  return <HealingStoriesPage />;
}
