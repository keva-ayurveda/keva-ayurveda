import type { SeoPage } from "@/lib/page-seo";

/**
 * The two disease list pages, which keep their original addresses, titles, dates and intro text:
 * /diseases (kevaayurveda.com/diseases) and /additional-specialities (kevaayurveda.com/additional-specialities).
 * On the original site each disease's full text sat on those pages. Here each disease has its own page,
 * /diseases/<slug>; the list pages show every disease with a short intro and a link to it, and each entry has an
 * anchor, so /diseases#<slug> and the old /additional-specialities#<anchor> links land on the right entry.
 * The lists themselves are in content/disease-links.
 */
export const diseasesIndex = {
  title: "Diseases",
  intro:
    "Any condition that causes pain, discomfort, distress to the individual, dysfunction in the body is considered as a disease. Diseases not only affect the individual physically but also emotionally, and in some cases so much so that, it affects the individual’s perspective on life. There are numerous conditions and disorders that can affect a human being. Here you will find the symptoms, conditions and diseases arranged by category, in order to provide apt help in finding and retrieving information pertaining to the topic at hand, quickly and efficiently.",
  heroImage: "/hero/slide-shirodhara.webp",
};

export const diseasesSeo: SeoPage = {
  path: "/diseases",
  title: diseasesIndex.title,
  seoTitle: "Diseases - Keva Ayurveda",
  // The live page has no meta description; this is its Open Graph text.
  ogDescription:
    "Diseases Diseases Any condition that causes pain, discomfort, distress to the individual, dysfunction in the body is considered as a disease. Diseases not only affect the individual physically but also emotionally, and in some cases so much so that, it affects the individual’s perspective on life. There are numerous conditions and disorders that can affect […]",
  publishedAt: "2022-04-05T14:15:31+00:00",
  modifiedAt: "2022-09-26T13:14:53+00:00",
};

export const additionalIndex = {
  // The address is spelt "specialities"; the page's own heading on the original site is "Additional Specialties".
  title: "Additional Specialties",
  intro:
    "Are you troubled with digestive issues? Do you have Psoriasis? Are you suffering from any health condition and seek relief? Well, your search for Ayurveda ends here. At Keva Ayurveda, various conditions are treated following the treatments protocols mentioned in Ayurveda. Below are brief descriptions of some of the common conditions. Consult our Doctors at Keva Ayurveda for an accurate diagnosis of your condition followed by in depth treatment regime.",
  heroImage: "/hero/slide-spine.webp",
};

export const additionalSeo: SeoPage = {
  path: "/additional-specialities",
  title: "Additional Specialities",
  seoTitle: "Additional Specialities - Keva Ayurveda",
  // The live page has no meta description; this is its Open Graph text.
  ogDescription:
    "Additional Specialties Are you troubled with digestive issues? Do you have Psoriasis? Are you suffering from any health condition and seek relief? Well, your search for Ayurveda ends here. At Keva Ayurveda, various conditions are treated following the treatments protocols mentioned in Ayurveda. Below are brief descriptions of some of the common conditions. Consult our […]",
  publishedAt: "2022-03-07T02:29:10+00:00",
  modifiedAt: "2025-06-23T09:02:21+00:00",
};
