import type { SeoPage } from "@/lib/page-seo";

/*
 * The facials page (/ayurveda-facials), moved from the WordPress site. WordPress had two pages that said the
 * same thing twice: a list of the seven facials and a details page describing each (/ayurveda-facials-details).
 * They are one page here: each facial shows its bullets and its description, under the details page's anchor
 * (`#<id>`), and the old details address redirects here (lib/redirects.ts), so old links land on the same facial.
 * The wording is the live pages' (kevaayurveda.com, Dec 2026), tidied for spacing only. The live enquiry form is
 * not rebuilt: "Make an Appointment" goes to the consultation booking page.
 */

/** Head tags mirror the live WordPress list page: its title, dates and picture; it has no meta description. */
export const facialsSeo: SeoPage = {
  path: "/ayurveda-facials",
  title: "Ayurveda Facials",
  seoTitle: "Ayurveda Beauty Treatments - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "Ayurveda Facials Somebody once said, “Be good to your skin, you will wear it every day for the rest of your life”. Skin care is a very essential part of personal care regime. Everybody wants a clear blemish free radiant skin. At Keva Ayurveda we have a wide range of herbal facials that are natural […]",
  ogImage: { url: "/ayurveda-facials/facials.png", width: 344, height: 387 },
  publishedAt: "2022-03-07T02:36:19+00:00",
  modifiedAt: "2024-04-10T12:32:35+00:00",
};

export type Facial = {
  /** The facial's anchor, as on the WordPress details page. */
  id: string;
  name: string;
  /** 200 x 200 illustration in /public/ayurveda-facials. */
  image: string;
  /** The list page's bullets. */
  points: readonly string[];
  /** The details page's paragraph. */
  detail: string;
  /** Bullets the details page shows under the paragraph. */
  detailPoints?: readonly string[];
};

const items: Record<string, Facial> = {
  "anti-tan-facial": {
    id: "anti-tan-facial",
    name: "Anti-Tan Facial",
    image: "/ayurveda-facials/anti-tan-facial-icon.png",
    points: ["Protects skin from the harmful effects of Sun.", "Fades tan, softens and heal the sun damaged skin.", "Leaves the skin soft and radiant."],
    detail:
      "Sun tan may appear because of one day sun exposure or may develop due to continuous sun exposure. Sun tan should be cared when it is appeared and remedies should be taken immediately. Our special Anti-Tanning facial helps in reducing Tanning affect on the skin, leave it looking softer, more radiant, refreshed and moisturized.",
  },
  "fruit-facial": {
    id: "fruit-facial",
    name: "Fruit Facial",
    image: "/ayurveda-facials/fruit-facial-icon.png",
    points: [
      "Helps revive the skin leaving it fresh and rejuvenated.",
      "Helps get rid of dryness and dullness.",
      "Takes off impurities and thus skin looks clear and brighter.",
    ],
    detail:
      "In this therapy, fruits which are rich in anti oxidants are used and massaged very gently on the skin, followed by the application of fruit paste. The paste is left on the face for some time and later washed with warm water. This gives a more radiant skin, at the same time the newly exposed skin breathes better.",
  },
  "anti-wrinkle-facial": {
    id: "anti-wrinkle-facial",
    name: "Anti Wrinkle Facial",
    image: "/ayurveda-facials/anti-wrinkle-facial-icon.png",
    points: ["Reduce the signs of ageing.", "Boosts collagen formation.", "Leaves skin hydrated and youthful."],
    detail:
      "Our special Anti Wrinkle facial helps in reducing the aging processes, arresting the degeneration of the skin cells and increasing the glow of the face. It helps to reduce wrinkles on the face and feel more fresh, vital and youthful looking skin.",
  },
  "navara-facial": {
    id: "navara-facial",
    name: "Navara Facial",
    image: "/ayurveda-facials/navara-facial-icon.png",
    points: ["Removes dryness of the skin leaving it moisturized.", "Strengthens the facial muscles.", "Removes tan and improves skin tone."],
    detail:
      "A very special facial done using navara rice cooked well with milk & herbal decoction. This helps in reducing suntan, pigmentation, prevents sagging of skin, making it more firm, softer & radiant.",
  },
  "skin-whitening-facial": {
    id: "skin-whitening-facial",
    name: "Skin Whitening Facial",
    image: "/ayurveda-facials/skin-whitening-facial-icon.png",
    points: ["Reduces acne, dark spots and patchy skin.", "Gives instant glow leaving the skin soft and supple."],
    detail:
      "Finding the right skin whitening treatment can be difficult, but not impossible. After our regular special Skin whitening facial, you will look more fresh, younger and fairer than before. In this the natural active ingredients increase the bio-availability of the whitening of ingredients and allow skin penetration.",
  },
  "anti-acne-facial": {
    id: "anti-acne-facial",
    name: "Anti Acne Facial",
    image: "/ayurveda-facials/anti-acne-facial-icon.png",
    points: ["Clears and softens the skin.", "Reduce acne.", "Reduces dark spots."],
    // As on the live page, which repeats the Anti Wrinkle paragraph and the Anti-Tan bullets here (its own
    // mistake). Kept word for word until Keva supplies the Anti Acne wording.
    detail:
      "Our special Anti Wrinkle facial helps in reducing the aging processes, arresting the degeneration of the skin cells and increasing the glow of the face. It helps to reduce wrinkles on the face and feel more fresh, vital and youthful looking skin.",
    detailPoints: ["Protects skin from the harmful effects.", "Fades tan, softens and heal the sun damaged skin.", "Leaves the skin soft and radiant."],
  },
  "anti-blemishing-facial": {
    id: "anti-blemishing-facial",
    name: "Anti Blemishing Facial",
    image: "/ayurveda-facials/anti-blemishing-facial-icon.png",
    points: [
      "Reduces Pigmentation.",
      "Helps revive the skin leaving it fresh and rejuvenated.",
      "Fades freckles.",
      "Lightens and evens skin tone.",
    ],
    detail:
      "Our Anti Blemishing facial has usage of pure herbal products, which will leave your skin looking softer, refreshed and moisturized. The special ingredients which not only reduce Hyper Pigmentation and freckles, lighten and even skin tone reduces blemishes and uneven skin tones but improve skin clarity.",
  },
};

const pick = (ids: readonly string[]): Facial[] => ids.map((id) => items[id]!);

export const facials = {
  title: "Ayurveda Facials",
  intro:
    "Somebody once said, “Be good to your skin, you will wear it every day for the rest of your life”. Skin care is a very essential part of personal care regime. Everybody wants a clear blemish free radiant skin. At Keva Ayurveda we have a wide range of herbal facials that are natural and bring a glow in your skin. Try these facials and you would never want one anywhere else.",
  image: { src: "/ayurveda-facials/facials.png", alt: "A woman with a herbal face pack and a flower in her hair", width: 344, height: 387 },
  /** The list page's order, as on the live page. */
  list: pick([
    "anti-tan-facial",
    "fruit-facial",
    "anti-wrinkle-facial",
    "navara-facial",
    "skin-whitening-facial",
    "anti-acne-facial",
    "anti-blemishing-facial",
  ]),
  video: { heading: "What our patients say", youtubeId: "NjDYAW9EbRM" },
  book: "Make an Appointment",
} as const;
