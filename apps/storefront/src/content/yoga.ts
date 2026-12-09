/*
 * Words for the yoga pages (`/yoga`, `/yoga/courses`). Written for Keva Ayurveda from the therapist's
 * own published profile. No prices here: those come from the API. Facts about the therapist are the
 * ones she publishes about herself; the clinic should confirm each before launch.
 */

export const yogaHub = {
  eyebrow: "Yoga therapy",
  title: "Yoga therapy courses you can follow at home",
  intro:
    "Yoga therapy for pregnancy, pain, hormones and everyday health, taught by a hospital-trained therapist, one lesson a day.",
  metaTitle: "Yoga therapy courses",
  metaDescription:
    "Guided yoga therapy courses you can follow at home, one lesson a day, taught by a hospital-trained yoga therapist.",
};

export const yogaCourses = {
  title: "All yoga therapy courses",
  intro: "Choose a programme by the health concern you want to work on. Courses marked “Coming soon” are not open for enrolment yet.",
  metaTitle: "Yoga therapy course catalogue",
  metaDescription:
    "Browse the yoga therapy courses by health concern, with the length and price of each course.",
};

export const therapist = {
  name: "Arpitha Kadubi",
  role: "Yoga therapist and nutritionist",
  summary:
    "Arpitha spent 7.5 years at Narayana Health, building a yoga therapy service inside a hospital and working alongside doctors. Her courses bring that experience to your home.",
  facts: [
    "7.5 years at Narayana Health",
    "Trained BNYS intern doctors",
    "Certified nutritionist",
    "500-hour RYT, prenatal certified",
    "Registered with Yoga Australia",
    "5,000+ patients",
    "Co-author of Janani, a pregnancy journal",
  ],
};

/** The challenge page ships in a later task, which sets this to true. Until then the hub shows the text without a link. */
export const YOGA_CHALLENGE_LIVE = false;

export const challengeTeaser = {
  eyebrow: "Free, no payment",
  title: "Try the 21-day challenge",
  body: "Answer five short questions and get a starting level: Seedling, Sapling, Warrior or Phoenix. Then check in once a day for 21 days, noting your mood, energy, water and sleep.",
  cta: "Start the challenge",
  note: "General guidance, not medical advice.",
};

export const howItWorks = [
  { title: "Choose a course", text: "Browse by health concern and pick the course that fits." },
  { title: "Enrol", text: "Pay once for the access period shown on the course page." },
  { title: "Follow one lesson a day", text: "Each day's lesson opens in turn; poses are shown with a beginner version." },
  { title: "Track your progress", text: "Mark each day complete and see how far you have come." },
];

export const safety = [
  "Check with your doctor before starting, especially during pregnancy or if you have a medical condition, and stop if anything hurts.",
  "Poses are shown with a beginner version.",
];

export const yogaFaqs: { q: string; a: string }[] = [
  {
    q: "Is it safe in my first trimester?",
    a: "Only with your doctor's go-ahead. If you have had bleeding or miscarriages, check with your doctor first.",
  },
  {
    q: "I've never done yoga. Can I do this?",
    a: "The courses are made for beginners, and poses are shown with a beginner version.",
  },
  {
    q: "What if I have high blood pressure, gestational diabetes or a low-lying placenta?",
    a: "Check with your doctor before you start, and follow their advice.",
  },
  {
    q: "What do I need?",
    a: "A non-slip mat and a sturdy chair without wheels. A block and a strap are optional; a dupatta works as a strap.",
  },
  {
    q: "Is it only for pregnancy?",
    a: "No. There are courses for back pain, women's health, weight, sleep and stress, gut health and more.",
  },
];
