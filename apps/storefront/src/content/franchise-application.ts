import type { SeoPage } from "@/lib/page-seo";

/*
 * The franchise application form (/franchise-application), moved from the WordPress site
 * (kevaayurveda.com/franchise-application/, Dec 2026). The questions and their order are the live form's.
 * Saved through POST /v1/franchise-applications (client module, see FRANCHISE.md); rules in
 * lib/franchise-application.ts. The live form's Rs.499 application payment is not carried over.
 */

/** Head tags mirror the live WordPress page: its title and dates; it has no meta description or picture. */
export const franchiseApplicationSeo: SeoPage = {
  path: "/franchise-application",
  title: "Franchise Application",
  parent: { name: "Franchise", path: "/best-franchisee-in-india" },
  seoTitle: "Franchise Application - Keva Ayurveda",
  // The live page's Open Graph text: the opening of the page.
  ogDescription:
    "Keva Ayurveda Franchisee Application Form Thank you for showing interest in Keva Ayurveda Franchisee. This form will help you prepare and present your personal and business information which is essential for our consideration in granting Franchise. Please complete it thoroughly and note that the completion of this application form places no continuing obligation on either […]",
  publishedAt: "2022-03-20T10:20:39+00:00",
  modifiedAt: "2022-07-29T10:56:56+00:00",
};

export const franchiseApplication = {
  title: "Keva Ayurveda Franchisee Application Form",
  intro: [
    "Thank you for showing interest in Keva Ayurveda Franchisee. This form will help you prepare and present your personal and business information which is essential for our consideration in granting Franchise.",
    "Please complete it thoroughly and note that the completion of this application form places no continuing obligation on either you or Keva Ayurveda.",
  ],

  groups: { you: "About you", address: "Residential Address", business: "Your business" },

  labels: {
    name: "Applicants Name",
    dateOfBirth: "Date of Birth",
    education: "Education",
    occupation: "Occupation",
    phone: "Your Mobile Number",
    email: "Your Email ID",
    addressLine1: "Address line 1",
    addressLine2: "Address line 2",
    pinCode: "Pin code",
    city: "City / District",
    state: "State",
    country: "Country",
    heardFrom: "How did you hear about Keva Ayurveda Franchise?",
    businessBackground: "Do you have any business background? If yes, pls specify?",
    turnover: "What is the turnover of your Existing Business?",
    investmentCapacity: "What is your investment capacity over a period of 6 months?",
    reason: "Why do you want to invest in Ayurveda Franchise?",
    dedicatedPerson: "Can you assign a dedicated person for handling Keva Ayurveda Franchise?",
  },

  /** What to fix, shown under the field as soon as its value is wrong. */
  errors: {
    name: "Enter your full name, using letters only.",
    dateOfBirth: "Enter your date of birth. Applicants must be 18 or older.",
    education: "Enter your education (at least 2 characters).",
    occupation: "Enter your occupation (at least 2 characters).",
    phone: "Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.",
    email: "Enter a valid email address.",
    addressLine1: "Enter your address.",
    addressLine2: "Please keep this under 120 characters.",
    pinCodeIndia: "Enter a valid 6-digit PIN code.",
    pinCode: "Enter a valid postcode.",
    city: "Enter your city or district, using letters only.",
    state: "Enter your state, using letters only.",
    country: "Enter your country, using letters only.",
    long: "Please keep this answer under 1,000 characters.",
    consent: "Please tick this box so we can contact you.",
  },

  pin: {
    checking: "Looking up this PIN code…",
    found: "City and state filled in from your PIN code. Change them if they are not right.",
  },

  consent:
    "I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.",
  submit: "Enquire Now",
  sending: "Sending…",

  status: {
    fix: "Please correct the highlighted fields, then try again.",
    invalid: "Some details were not accepted. Please check them, then try again.",
    failed: "We couldn't send your application just now. Please try again, or send it to us on WhatsApp.",
    whatsapp: "Send on WhatsApp",
  },
  whatsappIntro: "Franchise application from the Keva Ayurveda website",

  /** The screen shown once the application is saved (the live site's thank-you wording). */
  done: {
    title: "Thanks!",
    text: "We will reach out to you shortly. Thank you for trusting us with your health!",
    home: "Back to home",
    redirect: (seconds: number) => `Taking you to the home page in ${seconds} second${seconds === 1 ? "" : "s"}.`,
    stay: "Stay on this page",
  },
} as const;
