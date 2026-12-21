import type { SeoPage } from "@/lib/page-seo";
import type { Faq } from "@/types";

/*
 * The franchise page (/best-franchisee-in-india), moved from the WordPress site. The wording is the live page's
 * (kevaayurveda.com/best-franchisee-in-india/, Dec 2026), tidied for spacing only; its emoji bullets are drawn
 * as icons by the page. The figures are Keva's own and are kept as written, including where two sections differ.
 */

/** Head tags mirror the live WordPress page: its title, dates and banner; it has no meta description. */
export const franchiseSeo: SeoPage = {
  path: "/best-franchisee-in-india",
  title: "Franchise",
  seoTitle: "Franchise - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "🌿 Partner with India’s Leading NABH-Accredited Ayurveda Brand Own a Keva Ayurveda Franchise and Be a Part of India’s Ayurveda Revolution  About Keva Ayurveda Keva Ayurveda is India’s first NABH-accredited Ayurvedic company, recognized for its authentic, evidence-based, and result-oriented treatments.We are also IRDA Approved and ROHINI Registered, ensuring that all our centers meet the highest standards of quality, safety, and transparency […]",
  ogImage: { url: "/franchise/banner.jpg", width: 1920, height: 650 },
  publishedAt: "2022-03-20T10:05:23+00:00",
  modifiedAt: "2025-10-10T11:15:07+00:00",
};

export type FranchiseIcon = "weight" | "joint" | "sleep" | "brain" | "digestive" | "skin" | "rejuvenation";

/** "Apply now" goes to the application form, as on the live site. */
export const franchiseApplicationHref = "/franchise-application";

/** A WhatsApp chat with Keva's number, the message filled in: the way to apply while the form cannot save yet. */
export const franchiseApplyHref = `https://api.whatsapp.com/send?phone=918050080058&text=${encodeURIComponent(
  "Hello, I would like to apply for a Keva Ayurveda franchise.",
)}`;

export const franchise = {
  title: "Franchise",
  heading: "Partner with India’s Leading NABH-Accredited Ayurveda Brand",
  lead: "Own a Keva Ayurveda Franchise and Be a Part of India’s Ayurveda Revolution",
  apply: "Apply now",

  /** The live page's banner. Its wording is drawn into the picture, so `alt` repeats all of it. */
  banner: {
    src: "/franchise/banner.jpg",
    width: 1920,
    height: 650,
    alt: "Best Franchise to invest in India (by Franchise Asia). Keva Ayurveda Healthcare Pvt Ltd: established in 2011, 6 franchisees currently, headquartered in Bangalore.",
  },

  about: {
    heading: "About Keva Ayurveda",
    paragraphs: [
      "Keva Ayurveda is **India’s first NABH-accredited Ayurvedic company**, recognized for its authentic, evidence-based, and result-oriented treatments.",
      "We are also **IRDA Approved** and **ROHINI Registered**, ensuring that all our centers meet the highest standards of quality, safety, and transparency in patient care.",
      "Since our inception, we have successfully treated over **45,000+ patients** across India through personalized Ayurvedic treatments guided by qualified and experienced Ayurveda doctors.",
    ],
  },

  expertise: {
    heading: "Our Expertise",
    intro: "We specialize in curative and preventive Ayurveda treatments for a wide range of chronic and lifestyle conditions, including:",
    items: [
      { icon: "weight", text: "Obesity & Weight Management" },
      { icon: "joint", text: "Arthritis & Joint Pain" },
      { icon: "sleep", text: "Insomnia & Stress Disorders" },
      { icon: "brain", text: "Paralysis & Post-Stroke Recovery" },
      { icon: "digestive", text: "Digestive & Detoxification Therapies" },
      { icon: "skin", text: "Psoriasis, Acne & Skin Disorders" },
      { icon: "rejuvenation", text: "De-Addiction & Rejuvenation Programs" },
    ] satisfies { icon: FranchiseIcon; text: string }[],
    closing:
      "Each treatment is customized according to the individual’s **body constitution (Prakriti)** and **dosha balance**, combining classical Ayurveda with modern clinical research.",
  },

  why: {
    heading: "Why Partner with Keva Ayurveda?",
    intro:
      "Investing in a Keva Ayurveda Franchise means joining a trusted and proven brand that ensures **complete operational support** and a **hassle-free business model**.",
    groups: [
      {
        heading: "Strong Brand Credentials",
        items: [
          "India’s First NABH-Accredited Ayurveda Company",
          "IRDA Approved & ROHINI Registered – enabling insurance empanelments",
          "10+ Medical Recognitions and 20+ Awards for excellence in Ayurveda",
        ],
      },
      {
        heading: "End-to-End Franchise Support",
        items: [
          "**Turnkey Setup:** Complete clinic setup designed and managed by Keva Ayurveda",
          "**Qualified Doctors & Therapists:** Provided and trained by our central team",
          "**Standardized Pricing & Quality Control:** Ensures consistent service across all centers",
          "**Centralized Marketing & Branding:** Supported through website, social media, and partner platforms",
          "**Technology Support:** Integration with Practo, JustDial, Lybrate, IndiaMART, and other online partners",
          "**Feedback & Patient Management Systems:** Ensuring transparency and quality assurance",
        ],
      },
      {
        heading: "Minimal Effort – Maximum Return",
        text: "Our franchise model allows investors to be completely tension-free from **HR, quality, and operations management**, as all key aspects are handled by Keva Ayurveda’s corporate team.",
      },
    ] as { heading: string; items?: string[]; text?: string }[],
  },

  industry: {
    heading: "Why the Ayurveda Franchise Industry Is Growing",
    paragraphs: [
      "With increasing awareness about natural and preventive healthcare, the **Ayurveda and wellness industry in India is projected to reach USD 16 billion by 2028**.",
      "Ayurveda is no longer an alternative — it is becoming a **mainstream healthcare solution**.",
      "Now is the perfect time to partner with a trusted, established, and research-backed Ayurveda brand like **Keva Ayurveda**.",
    ],
  },

  model: {
    heading: "Franchise Business Model at a Glance",
    columns: ["Aspect", "Details"],
    rows: [
      ["Investment Range", "₹20 – ₹30 Lakhs (depending on location & size)"],
      ["Space Required", "2400 – 4000 sq. ft."],
      ["Setup Time", "60–90 days"],
      ["ROI Period", "24–36 months (Depending on location & size) *"],
      ["Support Provided", "Operations, HR, Marketing, Doctor Training, Quality Control, NABH SOP’s, and Digital Marketing"],
    ],
  },

  presence: {
    heading: "Our Presence & Expansion Plans",
    paragraphs: [
      "Keva Ayurveda currently operates **9+ clinics** across major Indian cities, serving over **1,00,000+ patients** through clinical and online platforms.",
      "We are now expanding **pan-India and internationally** through a franchise model, bringing authentic Ayurveda to every city.",
    ],
  },

  recognitions: {
    heading: "Recognitions & Accreditations",
    items: [
      "**NABH Accredited** Ayurveda Centers",
      "**IRDA Approved** for Insurance Integration",
      "**ROHINI Registered** for Hospital Network Recognition",
      "**10+ Medical Accreditations**",
      "**20+ National & International Awards**",
    ],
  },

  choose: {
    heading: "Why Choose Keva Ayurveda Franchise",
    items: [
      "Proven business model with high success rate",
      "Low operational risk, high credibility",
      "NABH-accredited process ensures trust and insurance tie-ups",
      "Continuous doctor training and clinical guidance",
      "Centralized digital marketing and lead generation",
    ],
  },

  faqHeading: "FAQ's",

  join: {
    heading: "Join the Ayurveda Growth Movement",
    note: "Now inviting franchise partners across India and abroad.",
  },
};

/** The live page's questions, in its order. */
export const franchiseFaqs: Faq[] = [
  {
    q: "Why should I invest in Ayurveda?",
    a: [
      [
        "The Ayurveda Market in India is valued at about USD 4.4 billion as of 2018.",
        "The Industry is expected to grow at a CAGR of 17% over 2015-2025.",
        "Rising per capita Income in India from USD 1430.2 in FY 2009-10 to USD 1977.3 in FY 2017-18 means study growth in the ability to access health care and related services.",
        "Changing disease patterns from traditional health problems to lifestyle diseases.",
        "During the period of 2013-18 medical tourism witnessed a growth at a CAGR of 27% with an inflow of medical tourist of 3.2 million. Further Medical tourism in India is estimated to be around USD 9 billion by 2020.",
      ],
    ],
  },
  {
    q: "Why Keva Ayurveda?",
    a: [
      [
        "10+ Medical Recognitions",
        "12+ Awards",
        "9+ Branches",
        "Accredited with NABH- National Accreditation Board for Hospitals & Healthcare Providers which ensures high quality of care and patient safety. The patients or customers get services by credentials medical staff. NABH enables the organisation in demonstrating commitment to quality care. Accreditation provides an objective system of empanelment by insurance and other third parties. This also gives access to reliable and certified information on facilities, infrastructure and level of care.",
        "Avails the services of multiple channel partners who host the services of the company on their websites, some of which include practo.com, Just dial, Sulekha, Lybrate, gympik.com, indiamart.com, weddingplz.com, bangalorebest.com, ilittle app, bengalurutourismm.com",
        "Provides healthcare services to 20000+ customers & 15000+ patients",
        "Received 5+ medical recognitions & 7+ awards.",
        "25+ trained medical personnel, therapists and administration staff",
        "Huge scope for up scaling",
      ],
    ],
  },
  {
    q: "Any Accreditation / Awards of Keva Ayurveda?",
    a: [
      [
        "Top 10 Fastest Growing Healthcare Companies – www.siliconreview.com",
        "Highly Recommended Ayurveda Hospital in Bangalore – www.practo.com",
        "Highly Rated Ayurveda Center in Bangalore- www.justdial.com",
        "Best Ayurveda Centre in Bangalore – www.bangalorebest.com",
        "Best Weight Loss Centre in India – Obesity Research Priorities of India",
        "Best Ayurveda Hospital in Bangalore- www.wordlistmania.com",
        "Best Weight Loss Clinic in Bangalore – www.stylecraze.com",
        "Best Ayurveda Clinic- India Healthcare Awards",
        "Best Regional Ayurveda Centre – AYUSH",
        "Top 3 Ayurveda Hospital in Bangalore – https://bit.ly/2CnHvyU",
        "Top 100 Brands to invest in India ( Check 78th Position ) https://bit.ly/2HgMTVO",
      ],
    ],
  },
  {
    q: "Do I need to own the property?",
    a: ["It is not mandatory to own the property. You can take the property on lease as long as you have the right to enter into this engagement."],
  },
  {
    q: "What kind of property are we looking for?",
    a: [
      "We are looking at commercial properties with 1500-3000 square feet carpet areas, compliant with applicable laws and regulatory requirements. We would prefer locations which are near prominent locations, near high footfall areas, near schools etc",
      ["Sufficient space to provide for parking", "Preferable residential building to avoid interior expenses."],
    ],
  },
  { q: "How much is Keva Ayurveda Franchisee Fee?", a: ["7 lakhs + GST ( Non Refundable )"] },
  {
    q: "How much additional money do i need to invest other Franchisee Fee?",
    a: [
      "a. Estimated investment for a 1200-1500 sq.ft area with 2 treatment rooms would cost approximately 10 lakhs which is exclusive of Franchisee Fee & Property Deposit, if it’s rented or lease. Additional working Capital of 5 lakhs for operating the centre for 6 months or until you break even.",
      "b. Estimated investment for a 1800-2400 sq.ft area with 3 treatment rooms would cost approximately 14 lakhs which is exclusive of Franchisee Fee & Property Deposit, if it’s rented or lease. Additional working Capital of 5 lakhs for operating the centre for 6 months or until you break even.",
    ],
  },
  { q: "When can i break even?", a: ["Within 6-8 months (Based on geographical location & the team)"] },
  { q: "When can I expect return on my investment?", a: ["Within 18-24 months (Based on geographical location & the team)"] },
  {
    q: "How much time does it take to make the center operational?",
    a: ["Once you finalise on the property and pay deposit to the property owner, we require 45 -60 days time to make the center operational."],
  },
  { q: "Is the agreement renewable?", a: ["Yes"] },
  {
    q: "What are the licenses / Statutory compliance requirements?",
    a: [
      [
        "Registered Pvt Ltd, Proprietor,OPC , LLP company",
        "Labour License",
        "Doctors Registration License",
        "Trade License",
        "GST Number",
        "Professional Indemnity",
        "Public Liability",
        "Fire Insurance",
      ],
    ],
  },
  { q: "Do i need to pay any royalty to Keva Ayurveda?", a: ["Yes, 10% royalty to be paid every month on net revenue."] },
];
