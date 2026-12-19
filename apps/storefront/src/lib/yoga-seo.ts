import type { YogaCourse } from "@store/storefront-kit";

/* Structured data for the yoga pages. Pure functions: the page passes the site details in. */

const origin = (url: string) => url.replace(/\/+$/, "");

/** Used when a course has no description of its own. Built only from fields the API returned. */
export function courseDescription(course: Pick<YogaCourse, "title" | "subtitle" | "lengthDays">, siteName: string): string {
  const what = course.subtitle ? `${course.title}: ${course.subtitle}` : course.title;
  const kind = course.lengthDays ? `A ${course.lengthDays}-day yoga therapy course` : "A yoga therapy course";
  return `${what}. ${kind} from ${siteName}.`;
}

/**
 * schema.org Course; a single offer (price in rupees, from the API's paise) only while yoga payments are on and the
 * course is enrollable and has a price: an offer must be something a visitor can buy.
 */
export function courseJsonLd(course: YogaCourse, site: { name: string; url: string }, description: string, paymentsOn: boolean) {
  const url = `${origin(site.url)}/yoga/courses/${course.slug}`;
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.title,
    description,
    url,
    provider: { "@type": "Organization", name: site.name, url: origin(site.url) },
    ...(course.lengthDays ? { timeRequired: `P${course.lengthDays}D` } : {}),
    ...(paymentsOn && course.enrollable && course.status !== "coming_soon" && course.price
      ? {
          offers: {
            "@type": "Offer",
            price: (course.price / 100).toFixed(2),
            priceCurrency: "INR",
            url,
          },
        }
      : {}),
  };
}

/** FAQPage for exactly the questions and answers shown on the page. */
export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };
}
