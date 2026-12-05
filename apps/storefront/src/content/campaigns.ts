import { conditionCategories, doctors, reviewPlatforms, trustStats } from "@/content/home";
import type { Doctor } from "@/types";

/**
 * Google Ads landing pages, one entry per condition, built at `/diseases/<slug>` and kept out of search.
 * All copy is the original site's (kevaayurveda.com/diseases). Items written "Label: text" show the label in bold.
 * Add a campaign by adding an entry here.
 */
/** "disease" sections explain the condition; "treatment" sections cover Ayurvedic treatment and lifestyle. */
export type CampaignSection = { heading: string; group: "disease" | "treatment"; paragraphs?: string[]; items?: string[] };

export type CampaignPage = {
  slug: string;
  /** shown in the kicker and the page title */
  condition: string;
  /** banner headline */
  headline: string;
  /** opening paragraph under the headline */
  intro: string;
  /** banner photo */
  image: string;
  imageAlt: string;
  /** which category's conditions are listed at the end */
  conditionCategory: string;
  /** doctors whose specialties or areas match are featured */
  doctorMatch: RegExp;
  sections: CampaignSection[];
};

export const campaigns: CampaignPage[] = [
  {
    slug: "arthritis",
    condition: "Gouty Arthritis",
    headline: "Gouty Arthritis",
    intro:
      "Gouty arthritis is a painful metabolic disease that occurs when there is an excess of uric acid in the bloodstream, leading to the formation of uric acid crystals. These crystals deposit in the cartilaginous joints, causing severe pain, swelling, and inflammation. It is most commonly seen in the big toe, but can affect other joints as well, leading to discomfort and mobility issues.",
    image: "/hero/slide-spine.webp",
    imageAlt: "Ayurveda therapist treating a patient's back",
    conditionCategory: "spine-joint",
    doctorMatch: /arthritis|gout|joint|spine|sciatica|spondyl/i,
    sections: [
      {
        heading: "What is Gouty Arthritis?",
        group: "disease",
        paragraphs: [
          "Gouty arthritis is a painful metabolic disease that occurs when there is an excess of uric acid in the bloodstream, leading to the formation of uric acid crystals. These crystals deposit in the cartilaginous joints, causing severe pain, swelling, and inflammation. It is most commonly seen in the big toe, but can affect other joints as well, leading to discomfort and mobility issues.",
        ],
      },
      {
        heading: "Symptoms of Gouty Arthritis",
        group: "disease",
        items: [
          "Fever: A low-grade fever often accompanies gout attacks.",
          "Swelling: Swollen joints, especially the affected areas, can be extremely painful and tender.",
          "Inflammation: Red, swollen, and inflamed joints, particularly after a gout flare-up.",
          "Burning Sensation: A burning pain around the joint, often making movement painful.",
          "Itching: Itching around the affected joint due to swelling and irritation.",
          "Swollen Joints: Typically affecting the toes, knees, or fingers, joints become enlarged and very tender to touch.",
        ],
      },
      {
        heading: "Ayurvedic Treatment for Gouty Arthritis",
        group: "treatment",
        paragraphs: [
          "Ayurveda offers a holistic approach to managing gouty arthritis, focusing on restoring balance to the body’s Vata and Kapha doshas and reducing the buildup of uric acid. Ayurvedic treatments for gouty arthritis include Panchakarma, internal medicines, and external therapies that help alleviate symptoms and improve joint function.",
        ],
      },
      {
        heading: "Panchakarma Treatment for Gouty Arthritis",
        group: "treatment",
        items: [
          "Snehapana: Herbal oil therapy to balance the body’s doshas and promote detoxification.",
          "Vasti: Therapeutic enemas that cleanse the digestive system and reduce inflammation in the joints.",
          "Abhyanga: A gentle oil massage to promote circulation and reduce joint pain.",
          "Curna Kizhi: Application of warm herbal powders on the affected joints to relieve pain and swelling.",
        ],
      },
      {
        heading: "Internal Ayurvedic Medicines",
        group: "treatment",
        items: [
          "Rasna Sapthakam Kashayam: An herbal decoction known for its anti-inflammatory properties, helping to reduce joint pain and swelling.",
          "Gandharvahastadi Erandam Kashayam: A powerful herbal remedy that alleviates pain and stiffness in joints, while also reducing uric acid levels in the body.",
        ],
      },
      {
        heading: "Home Remedies for Gouty Arthritis",
        group: "treatment",
        paragraphs: [
          "Along with Ayurvedic treatments, simple home remedies can help manage gout symptoms and improve joint health:",
        ],
        items: [
          "Raw Garlic: Eating 2-3 raw garlic cloves on an empty stomach can help lower uric acid levels and provide natural pain relief due to its anti-inflammatory properties.",
        ],
      },
      {
        heading: "Why Choose Ayurvedic Treatment for Gouty Arthritis?",
        group: "treatment",
        paragraphs: [
          "Ayurveda offers a comprehensive and natural solution to gouty arthritis by addressing the root cause of the condition—excess uric acid in the body. Ayurvedic treatments aim to balance the body’s energies, support detoxification, and reduce inflammation. This approach not only alleviates symptoms but also helps prevent future flare-ups by promoting overall joint health and metabolic balance.",
        ],
      },
      {
        heading: "Lifestyle Tips to Manage Gouty Arthritis",
        group: "treatment",
        paragraphs: [
          "To complement Ayurvedic treatments, here are some lifestyle tips to help manage gouty arthritis and prevent flare-ups:",
        ],
        items: [
          "Avoid High Purine Foods: Foods like red meat, shellfish, and alcohol can raise uric acid levels.",
          "Stay Hydrated: Drink plenty of water to help flush out excess uric acid from the body.",
          "Maintain a Healthy Weight: Excess weight can put additional stress on your joints, increasing the risk of gout attacks.",
          "Regular Exercise: Gentle activities like swimming or walking can help maintain joint mobility and reduce pain.",
        ],
      },
      {
        heading: "Contact Us for Personalized Ayurvedic Gouty Arthritis Treatment",
        group: "treatment",
        paragraphs: [
          "If you’re suffering from gouty arthritis, it’s important to treat the underlying cause of the condition and reduce inflammation. Our Ayurvedic specialists offer personalized consultations and effective treatments that can help alleviate pain and restore joint health naturally.",
        ],
      },
    ],
  },
];

export function getCampaign(slug: string) {
  return campaigns.find((c) => c.slug === slug);
}

/** Shared content a campaign page shows: doctors with photos, reviews, the category's conditions, the clinic-wide numbers. */
export function campaignData(c: CampaignPage) {
  const category = conditionCategories.find((x) => x.id === c.conditionCategory);
  const matched: Doctor[] = doctors.filter(
    (d) => d.cutout && c.doctorMatch.test([...(d.specialties ?? []), ...(d.areas ?? [])].join(" ")),
  );
  const fallback = doctors.filter((d) => d.cutout).slice(0, 3);
  return {
    conditions: category?.items ?? [],
    categoryLabel: category?.label ?? c.condition,
    doctors: (matched.length ? matched : fallback).slice(0, 3),
    reviews: reviewPlatforms.flatMap((p) => p.reviews.map((r) => ({ ...r, platform: p.platform }))).slice(0, 3),
    stats: trustStats,
  };
}
