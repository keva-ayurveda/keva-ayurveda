import type { SeoPage } from "@/lib/page-seo";

/*
 * The Balkatmane Ayurveda Retreat page (Udupi), moved from the WordPress site at the same address.
 * Headings, package names, durations, lists and contact details follow the live page; the longer
 * paragraphs are re-worded from it and the client should read them once. Typos on the live page
 * ("Wizdom", "Ayureda", "TripAdvisors") are corrected here.
 * Pictures live in public/retreat/: the live page's own photos, same file names, downloaded 20 Dec 2026. They are small
 * (Balkatmane photos 640×423, package photos 700×500, logos 149×149), so a larger banner photo from the client would help.
 */

export const retreatPath = "/keva-ayurveda-balkatmane-ayurveda-retreat-udupi";

export const retreatSeo: SeoPage = {
  path: retreatPath,
  title: "Balkatmane Ayurveda Retreat Udupi",
  seoTitle: "Keva Ayurveda | Balkatmane Ayurveda Retreat Udupi - Keva Ayurveda",
  // The live page has no meta description.
  ogImage: { url: "/retreat/bm-3.jpg", width: 640, height: 423 },
  publishedAt: "2024-06-20T09:00:00+00:00",
};

const photo = (file: string, alt: string) => ({ src: `/retreat/${file}`, alt });

export const retreat = {
  hero: {
    title: "Balkatmane Ayurveda Retreat, Udupi",
    lead: "Rest, rejuvenate and heal with authentic Ayurveda in the green heart of coastal Karnataka.",
    image: photo("bm-3.jpg", "The Balkatmane Ayurveda Retreat in Udupi"),
    points: [
      "TripAdvisor – Traveller's Choice Award",
      "Experience the Rich & Cultural Heritage of Karnataka",
      "A Perfect Place to Relax, Rejuvenate & Revitalise",
      "Best in Class Ayurveda Panchakarma facility",
      "4.6★ on Google",
      "Take Home the Wisdom of Ayurveda & Yoga",
    ],
  },

  features: [
    {
      title: "TripAdvisor Winner",
      text: "A Traveller's Choice Award winner three years running.",
      icon: "award",
    },
    {
      title: "Family Holiday Destination",
      text: "A family-friendly property: most returning guests are families, often travelling with elders.",
      icon: "family",
    },
    {
      title: "Ayurveda Wellness",
      text: "Qualified Ayurveda doctors and therapists guide short and long stays with treatments matched to you.",
      icon: "ayurveda",
    },
    {
      title: "Karnataka Hospitality",
      text: "Warm, local hospitality, with the culture and heritage of Karnataka woven into your stay.",
      icon: "hospitality",
    },
  ],

  aboutKeva: {
    heading: "About Keva Ayurveda",
    paragraphs: [
      "Keva Ayurveda began in 2011 with one aim: Authentic, Affordable & Accessible Ayurveda for all. It is **NABH accredited**, **IRDAI approved** and **ROHINI registered**, and is led by Dr. Krishna Kumar.",
      "From its headquarters in Bengaluru and more than nine locations, Keva Ayurveda treats conditions such as paralysis, infertility, Parkinson's, arthritis, osteoarthritis, psoriasis, eczema, PCOD, obesity and spondylitis, and offers rejuvenation and beauty care.",
    ],
  },

  aboutBalkatmane: {
    heading: "About Balkatmane",
    paragraphs: [
      "The Balkatmane retreat is run by Akkayya Hospitality Services, the group behind the Sai Vishram and Balkatmane brands. Their guiding line is “Love to Serve and Serve to Love”.",
      "Keva Ayurveda's doctors and therapists provide the Ayurveda programmes here, in a calm setting set apart from city life.",
    ],
  },

  gallery: {
    heading: "Explore Balkatmane",
    images: [
      photo("bm-3.jpg", "Veranda with carved wooden pillars and tiled floor"),
      photo("bm-4.jpg", "Lounge under a sloping wooden roof"),
      photo("bm-5.jpg", "Lawn in front of the retreat building"),
      photo("bm-6.jpg", "Courtyard lawn inside the two-storey retreat"),
      photo("bm-8.jpg", "Open pavilion with a wooden roof and red floor"),
      photo("bm-9.jpg", "Sitting room with bookshelves"),
      photo("bm-10.jpg", "Dining area with a patterned tiled floor"),
      photo("bm-11.jpg", "Shirodhara treatment table with its brass vessel"),
      photo("bm-12.jpg", "Ayurveda treatment room with a wooden table"),
      photo("spa-1.jpg", "Herbal oils and a brass bowl ready for treatment"),
      photo("spa-2.jpg", "Treatment room with a traditional wooden massage table"),
      photo("bm24.jpg", "Traditional tiled-roof building at Balkatmane"),
    ],
  },

  packages: {
    heading: "Our Packages",
    items: [
      {
        id: "weight-management",
        title: "Weight Loss Package",
        image: photo("wm2.jpg", "Weight management treatment"),
        text: "Extra weight comes from fat accumulation and a sluggish metabolism. This programme uses a specially designed diet and treatments to restart digestion and metabolism.",
        listHeading: "Why do you gain weight?",
        list: ["Lifestyle disorder", "PCOD", "Hypothyroid", "Hormonal imbalances", "Depression", "Stress"],
        duration: "10-15 days",
      },
      {
        id: "spine-joint-care",
        title: "Spine and Joint Care",
        image: photo("wm3.jpg", "Spine and joint care treatment"),
        text: "Ayurveda eases inflammation and muscle spasm and nourishes the joints, so that movement comes back with less pain.",
        listHeading: "Get Treated For",
        list: [
          "Rheumatoid arthritis",
          "Osteo arthritis",
          "Viral arthritis",
          "Psoriatic arthritis",
          "Gouty arthritis",
          "Ankylosing spondylitis",
          "Lumbago",
          "Lumbar spondylosis",
          "Cervical spondylosis",
          "Slip disc",
          "Sciatica",
          "Muscular spasms",
          "Frozen shoulder",
          "Sport related injuries",
        ],
        duration: "10-15 days",
      },
      {
        id: "skin-care",
        title: "Skin Care",
        image: photo("wm4.jpg", "Skin care treatment"),
        text: "Healthy skin starts from inside. Cleansing treatments and diet work on the cause of the skin problem, not only its surface.",
        listHeading: "Get Treated For",
        list: [
          "Psoriasis",
          "Vitiligo",
          "Urticaria / Hives",
          "Fungal infections",
          "Lichen planus",
          "Hyper pigmentation",
          "Acne",
          "Blemishes",
          "Eczema and many more",
        ],
        duration: "9-12 days",
      },
      {
        id: "panchakarma",
        title: "Panchakarma & Detoxification",
        image: photo("wm7.jpg", "Panchakarma detoxification"),
        text: "Panchakarma is Ayurveda's five-action cleansing, made up of Vamana, Virechanam, Vasthy, Nasyam and Raktamokshana. Your doctor chooses the therapies that suit you.",
        duration: "10-12 days",
      },
      {
        id: "insomnia-stress",
        title: "Insomnia and Stress Management",
        // The site's own Shirodhara photo (the Shirodhara treatment page's), not the live page's: the classic Ayurveda
        // therapy for sleep and stress, where the live page's bedroom photo read as a couple's problem.
        image: { src: "/treatments/hero/shirodhara.webp", alt: "Shirodhara: warm herbal oil poured on the forehead to calm the mind" },
        text: "Calming therapies, rest and a daily routine help the mind settle and bring back deep, natural sleep.",
        duration: "10-15 days",
      },
      {
        id: "rejuvenation",
        title: "Rasayana / Rejuvenation Therapy",
        image: photo("wm6.jpg", "Rejuvenation therapy"),
        text: "Rasayana therapy supports anti-ageing and builds immunity. Choose a short break or a longer stay.",
        durationOptions: ["1N/2D", "3N/4D", "7N/8D", "14N/15D"],
      },
    ],
  },

  yoga: {
    heading: "Take Home The Wisdom Of Yoga & Ayurveda Lifestyle!",
  },

  reach: {
    heading: "How to Reach?",
    lead: "Bengaluru is about 411 km from the retreat, which is about 8 km from Tekkatte.",
    ways: [
      {
        id: "road",
        title: "By Road",
        points: [
          "Option I: via Nelamangala, Kunigal and Hassan, then Mangalore, Udupi and Kota to Tekkatte, and turn right.",
          "Option II: via Chikmagalur and Agumbe, and turn left at Tekkatte.",
          "Option III: via Tumkur and Thirthahalli, and turn left at Tekkatte.",
        ],
      },
      {
        id: "bus",
        title: "By Bus",
        points: [
          "Take a luxury bus to Kundapur and get down at Tekkatte; complimentary pick-up from Tekkatte is provided.",
          "Operators include KSRTC, Durgamba Motors, Sri Durgamba Motors, VRL, SRS, Kamath and Sugama Motors.",
        ],
      },
      {
        id: "air",
        title: "By Air",
        points: [
          "The nearest airport is Mangalore, about 85 km away, with flights by SpiceJet, IndiGo and Go First.",
          "A pick-up can be arranged. Taxi fares are charged per km and include the return fare.",
        ],
      },
      {
        id: "train",
        title: "By Train",
        points: ["Train No. 16515 (Yeshwanthpur Jn Karwar Express) and Train No. 16523 (Karwar Express) run between Bengaluru and Kundapura."],
      },
    ],
  },

  associations: {
    heading: "Our Association",
    logos: [
      { name: "bigbasket", src: "/retreat/bigbasket.jpg", width: 149, height: 149 },
      { name: "HolidayIQ", src: "/retreat/HolidayIQ.jpg", width: 149, height: 149 },
      { name: "TripAdvisor", src: "/retreat/tripadvisor2017.jpg", width: 149, height: 149 },
      { name: "Wander Trails", src: "/retreat/wandertrails.jpg", width: 149, height: 149 },
      { name: "Yatra", src: "/retreat/Yatra.jpg", width: 149, height: 149 },
      { name: "Zomato", src: "/retreat/zomato.jpg", width: 149, height: 149 },
    ],
  },
} as const;

/** The enquiry form's choices (the same lists on the live page). */
export const retreatForm = {
  heading: "Enquire Now",
  months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  packages: ["Weight Management", "Spine & Joint Care", "Skin Care", "Panchakarma & Detoxification", "Insomnia & Stress Management", "Rejuvenation Therapy"],
  days: ["5", "7", "9", "12", "15", "21"],
  /** Where the enquiry says it came from; the admin shows it as the location. */
  location: "Balkatmane Retreat, Udupi",
  consent:
    "I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.",
  fields: {
    name: "Your name",
    email: "Your email ID",
    phone: "Your mobile number",
    month: "Travel month",
    package: "Select package",
    days: "Number of days",
  },
  placeholders: { month: "Select month", package: "Select a package", days: "Select days" },
  submit: "Submit",
  sending: "Sending…",
  errors: {
    name: "Please enter your name.",
    nameLetters: "Please enter your name using letters only.",
    email: "Please enter a valid email address.",
    phone: "Please enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.",
    consent: "Please tick this box so we can contact you.",
    invalid: "Please check your details, then try again.",
    failed: "We couldn't send that just now.",
    whatsapp: "Send your details on WhatsApp instead",
  },
  done: { title: "Thank you", text: "We have your enquiry and will contact you shortly." },
  whatsappIntro: "Retreat enquiry from the Keva Ayurveda website",
} as const;
