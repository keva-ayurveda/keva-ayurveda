/*
 * Words for the yoga pages (`/yoga`, `/yoga/courses`). Written for Keva Ayurveda from the therapist's
 * own published profile. No prices here: those come from the API. Facts about the therapist are the
 * ones she publishes about herself; the clinic should confirm each before launch.
 */

export const yogaHub = {
  eyebrow: "Yoga therapy",
  title: "Yoga therapy courses you can follow at home",
  intro:
    "Yoga therapy for pregnancy, pain, hormones and everyday health, designed by a hospital-trained therapist. Pay by the month here; the course is delivered by Aureva Yoga and you practise at home, day by day.",
  metaTitle: "Yoga therapy courses",
  metaDescription:
    "Guided yoga therapy courses you can follow at home, day by day, designed by a hospital-trained yoga therapist and delivered by Aureva Yoga.",
};

export const yogaCourses = {
  title: "All yoga therapy courses",
  intro: "Choose a programme by the health concern you want to work on. Courses marked “Coming soon” are not open for enrolment yet.",
  metaTitle: "Yoga therapy course catalogue",
  metaDescription:
    "Browse the yoga therapy courses by health concern, with the length and price of each course.",
};

export const therapist: {
  name: string;
  role: string;
  summary: string;
  /** Two ruled lists, side by side on wide screens. */
  groups: { title: string; items: string[] }[];
  /** The portrait in public/ and its alt text. */
  photo?: string;
  photoAlt: string;
  /** The small card over the corner of the portrait. */
  badge: { value: string; label: string };
} = {
  name: "Arpitha Kadubi",
  role: "Clinical Yoga Therapist, Founder of Aureva Yoga",
  summary:
    "Clinical yoga therapist with 13+ years of experience, specialising in back and pelvic pain, pregnancy and women's health.",
  groups: [
    {
      title: "Professionally",
      items: [
        "7.5 years of hospital-based yoga therapy as Visiting Consultant at Narayana Health, Bangalore",
        "Registered Prenatal Yoga Teacher (RPYT) with Yoga Australia and Yoga Alliance",
        "Completed 500-hour Yoga Alliance–accredited teacher training, plus prenatal and perinatal yoga certifications, including from S-VYASA",
        "Qualified nutritionist, bringing yoga, breathing and nutrition together in prenatal care",
      ],
    },
    {
      title: "Highlights",
      items: [
        "Has guided 2,000+ mothers through pregnancy and 5,000+ patients overall",
        "Trained BNYS intern doctors in yoga therapy at Narayana Health (2022–2026)",
        "Co-author of the Janani 5-in-1 Pregnancy Journal",
        "Founder of Aureva Yoga (aurevayoga.com): live online and in-person yoga therapy courses and 1:1 therapy",
      ],
    },
  ],
  photo: "/yoga/arpitha-kadubi.jpg",
  photoAlt: "Arpitha Kadubi, clinical yoga therapist, in a white coat",
  badge: { value: "13+ years", label: "in clinical yoga therapy" },
};

/** Four steps, each with its picture in `stepIcons` (components/yoga/yoga-icons.ts). */
export const howItWorks = [
  { title: "Choose a course", text: "Browse by health concern and pick the course that fits you." },
  { title: "Pay on Keva Ayurveda", text: "One secure payment on this site. The price on the course page is the whole price." },
  {
    title: "Get your login link by email from Aureva Yoga",
    text: "Aureva Yoga, who deliver the course, send it to the email address you give when you enrol.",
  },
  { title: "Practise day by day on Aureva Yoga", text: "Log in on Aureva Yoga's site and follow the course at home, at your own pace." },
];

/** The "How access works" lines on a course page, each with its picture in `accessIcons`. */
export const courseAccessSteps = [
  "Pay by the month, here on Keva Ayurveda. Each payment gives a month of access; renew when you want to continue.",
  "Aureva Yoga email you a link to log in, at the email address you give when you enrol.",
  "You practise on Aureva Yoga's site, day by day, at home.",
];

/** Aureva Yoga's own "Safe, every step" lines, in their words ("we" is Aureva Yoga, who deliver the courses). */
export const safety = {
  title: "Safe, every step",
  photoAlt: "A yoga therapist steadying a student's shoulders during a seated twist on a mat in a garden",
  lines: [
    "We check your medical history before you begin.",
    "Every pose has a safe, beginner version.",
    "We'll tell you when to stop and speak to your doctor.",
    "Safe from your first trimester, with your doctor's go-ahead.",
  ],
};

/** The questions on Aureva Yoga's home page, in their words, then the one about buying here. */
export const yogaFaqs: { q: string; a: string }[] = [
  {
    q: "Is it safe in my first trimester?",
    a: "Yes, with your doctor's go-ahead. If you've had bleeding or miscarriages, check with them first.",
  },
  {
    q: "I've never done yoga. Can I do this?",
    a: "Yes. Every session is beginner-friendly, with a simpler version of each pose.",
  },
  {
    q: "High BP, gestational diabetes or a low-lying placenta?",
    a: "Tell us in your health form and we'll adapt your practice or advise you to check with your doctor.",
  },
  {
    q: "Will yoga help me have a normal delivery?",
    a: "It prepares your body and improves your chances, but the final decision is a medical one.",
  },
  {
    q: "What do I need?",
    a: "A non-slip mat and a sturdy chair without wheels. A block and a strap are optional; a dupatta works as a strap.",
  },
  {
    q: "Is it only for pregnancy?",
    a: "No. There are programmes for back pain, fertility, PCOS, sleep, the pelvic floor and more.",
  },
  {
    q: "Can I continue after delivery?",
    a: "Yes, with the post-natal recovery programme.",
  },
  {
    q: "I'm in Australia. Can I join?",
    a: "Yes. Everything is online, and you can join from India or Australia.",
  },
  {
    q: "Where do I follow the course?",
    a: "On Aureva Yoga, who deliver the courses. After you pay on Keva Ayurveda, Aureva Yoga email you a link to set your password and log in.",
  },
];

/** Words for the Enrol button, its form and the enrolled view. No prices here: those come from the API. */
export const yogaLearn = {
  enrol: "Enrol",
  signInToEnrol: "Sign in to enrol",
  paymentsSoon: "Enrolment opens soon",
  confirming: "Confirming your payment…",
  stillConfirming: "We are confirming your payment. This page will update when your payment is confirmed. You can also refresh in a minute.",
  stillConfirmingStopped: "We are still confirming your payment. Please refresh this page in a few minutes.",
  checkingPayment: "Checking whether a payment went through…",
  noPaymentSeen:
    "We have not seen a payment yet. If you approved one in your UPI or banking app, please wait a few minutes and refresh before paying again.",
  paymentCheckFailed:
    "We could not check for a payment just now. If you approved one, please wait a few minutes and refresh before paying again.",
  paidFailed: "We could not confirm this payment. If money was taken, it will be matched or returned; please contact us with your payment reference.",
  paymentRef: (id: string) => `Payment reference: ${id}`,
  retry: "Try again",
  contactUs: "contact us",
  renew: "Renew",
  perMonth: "per month",
  confirmed: {
    before: "You're all set. Check your email for a link from Aureva Yoga to set your password. If it has not arrived within an hour, ",
    after: ".",
  },
  renewed: "Your access is renewed. Keep signing in to Aureva Yoga with the same email.",
  enrolled: {
    text: "You're enrolled. Your course is on Aureva Yoga.",
    link: "Log in to Aureva Yoga",
    until: (date: string) => `Your access runs until ${date}.`,
    renewSoon: (date: string) => `Your access ends on ${date}. Renew now to keep going; your progress is kept.`,
    ended: (date: string) => `Your access ended on ${date}. Renew to open the course again; your progress is kept.`,
    endedTitle: "Your access has ended",
    /** Shown when the partner's email with the password link could not be sent, and as a standing hint. */
    firstTime: {
      before: "First time? ",
      link: "Set your password",
      after: " with the same email you gave us, then log in.",
    },
    emailFailed: "Aureva Yoga could not email your login link. Set your password with the link below, using the same email you gave us.",
  },
  form: {
    title: "Your details",
    renewTitle: "Renew your course",
    description: (course: string) => `Enrol in ${course}.`,
    renewDescription: (course: string) => `Renew ${course}. Your details stay as you first gave them.`,
    months: "How many months?",
    monthsHint: "Each month gives 31 days of access. Access for the months you pay for starts today.",
    monthOption: (n: number) => (n === 1 ? "1 month" : `${n} months`),
    name: "Full name",
    email: "Email",
    phone: "Phone",
    share: "Your name, email and phone number are shared with Aureva Yoga, who deliver this course.",
    pay: (price: string) => `Pay ${price}`,
    paying: "Opening payment…",
    errors: {
      name: "Enter your full name.",
      email: "Enter a valid email address, like name@example.com.",
      phone: "Enter a valid phone number, with 10 digits for India.",
    },
  },
  errors: {
    generic: "We could not start your enrolment. You have not been charged. Please try again.",
    not_enrollable: "This course cannot be bought right now.",
    prepaid_unavailable: "Online payment is not available right now. You have not been charged. Please try again later.",
    yoga_delivery_unavailable: "Enrolment is not available right now. Please try again later.",
    already_enrolled: "You already have access to this course. You can renew in the last 4 days before it ends.",
    payment_pending: "Your earlier payment is still being processed. Please check again in a few minutes.",
    payment_review: "We could not confirm an earlier payment for this course. Please contact us before paying again.",
    windowFailed: "We could not open the payment window. You have not been charged. Please try again.",
    gateway: "Online payment is not working right now. You have not been charged. Please try again in a few minutes.",
    payment_gateway_error:
      "We could not reach the payment service. Please try again in a few minutes. If money has left your account, do not pay again; contact us.",
  },
};
