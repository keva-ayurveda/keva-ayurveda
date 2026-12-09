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

/** Words for the Enrol button, the enrolled view and the lesson player. No prices here: those come from the API. */
export const yogaLearn = {
  enrol: "Enrol",
  enrolling: "Opening payment…",
  signInToEnrol: "Sign in to enrol",
  signInToContinue: "Sign in to continue",
  renew: "Renew access",
  paymentsSoon: "Enrolment opens soon",
  confirming: "Confirming your payment…",
  stillConfirming: "We are confirming your payment. This page will update; you can also refresh in a minute.",
  retry: "Try again",
  errors: {
    generic: "We could not start your enrolment. You have not been charged. Please try again.",
    not_enrollable: "This course cannot be bought right now.",
    prepaid_unavailable: "Online payment is not available right now. You have not been charged. Please try again later.",
    amount_mismatch: "We could not match your payment to this course. If money was taken, it will be refunded; please contact us.",
    payment_not_captured: "Your payment has not been completed, so you have not been enrolled. If money was taken, it will be returned.",
    invalid_signature: "We could not confirm your payment. If money was taken, please contact us and we will sort it out.",
    gateway: "Online payment is not working right now. You have not been charged. Please try again in a few minutes.",
    verify: "We could not confirm your payment just now. If money was taken, you will get access shortly; refresh this page in a minute.",
  },
  progress: {
    title: "Your progress",
    summary: (done: number, total: number) => `${done} of ${total} days complete`,
    accessUntil: (date: string) => `Access until ${date}`,
    accessEnded: (date: string | null) => (date ? `Your access ended on ${date}.` : "Your access has ended."),
    locked: "Finish the previous day first",
    comingSoon: "Coming soon",
    done: "Complete",
    open: "Ready to watch",
    opensAt: (when: string) => `Opens at ${when}`,
    loadFailed: "We could not load your progress. Please refresh the page.",
  },
  lesson: {
    back: "Back to the course",
    videoSoon: "Video coming soon",
    videoTitle: (title: string) => `Lesson video: ${title}`,
    markComplete: "Mark day complete",
    marking: "Saving…",
    completed: "Day complete. Well done.",
    watchRequired: "Watch the lesson to the end to mark it complete.",
    watchHint: "The button unlocks when the video ends.",
    locked: "Finish the previous day first.",
    noAccess: "Your access has ended.",
    loadFailed: "We could not load this lesson. Please try again.",
    signIn: "Sign in to open this lesson.",
  },
};
