import { IN_MOBILE_RE, IN_PIN_RE, ISO_DATE_RE, isEmail, PERSON_NAME_RE, PLACE_RE, POSTCODE_RE } from "@store/core";
import { franchiseApplication as copy } from "@/content/franchise-application";

/*
 * The franchise application form's rules, pure so they can be tested; the form is
 * components/franchise/franchise-application-form.tsx. The field rules are the shared ones in @store/core
 * (packages/core/src/validation.ts), which the API checks again (apps/api/src/lib/franchise.ts, client module,
 * see FRANCHISE.md): one source, so the two cannot drift.
 */

export interface FranchiseValues {
  name: string;
  /** YYYY-MM-DD, as a date input holds it. */
  dateOfBirth: string;
  education: string;
  occupation: string;
  /** The bare 10 digits; "+91" is fixed in front, as on the checkout. */
  phone: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  pinCode: string;
  city: string;
  state: string;
  country: string;
  heardFrom: string;
  businessBackground: string;
  turnover: string;
  investmentCapacity: string;
  reason: string;
  dedicatedPerson: string;
  consent: boolean;
}

export type FranchiseField = keyof FranchiseValues;

export const EMPTY_FRANCHISE: FranchiseValues = {
  name: "",
  dateOfBirth: "",
  education: "",
  occupation: "",
  phone: "",
  email: "",
  addressLine1: "",
  addressLine2: "",
  pinCode: "",
  city: "",
  state: "",
  country: "India",
  heardFrom: "",
  businessBackground: "",
  turnover: "",
  investmentCapacity: "",
  reason: "",
  dedicatedPerson: "",
  consent: false,
};

export const FRANCHISE_FIELDS = Object.keys(EMPTY_FRANCHISE) as FranchiseField[];
export const LONG_ANSWERS = ["heardFrom", "businessBackground", "turnover", "investmentCapacity", "reason", "dedicatedPerson"] as const;
export const LONG_ANSWER_MAX = 1000;
export const MIN_AGE = 18;

/** The shared rules, under the names this form has always used (a name, a place, a postcode outside India). */
export const NAME_RE = PERSON_NAME_RE;
export { PLACE_RE, POSTCODE_RE };

export const isIndia = (country: string) => country.trim().toLowerCase() === "india";

/** Whole years since a YYYY-MM-DD birth date; null when it is not a real date. */
export function ageOn(dateOfBirth: string, now: Date): number | null {
  if (!ISO_DATE_RE.test(dateOfBirth)) return null;
  const t = Date.parse(`${dateOfBirth}T00:00:00Z`);
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== dateOfBirth) return null;
  const [y, m, d] = dateOfBirth.split("-").map(Number) as [number, number, number];
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

/** The latest birth date the form takes (18 years ago today), YYYY-MM-DD, for the date input's `max`. */
export function latestBirthDate(now: Date): string {
  const d = new Date(now.getFullYear() - MIN_AGE, now.getMonth(), now.getDate());
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** What is wrong with one field, or "" when it is fine. */
export function franchiseFieldError(field: FranchiseField, v: FranchiseValues, now: Date = new Date()): string {
  const e = copy.errors;
  const len = (s: string) => s.trim().length;
  switch (field) {
    case "name":
      return NAME_RE.test(v.name.trim()) ? "" : e.name;
    case "dateOfBirth": {
      const age = ageOn(v.dateOfBirth, now);
      return age !== null && age >= MIN_AGE && age <= 100 ? "" : e.dateOfBirth;
    }
    case "education":
      return len(v.education) >= 2 && len(v.education) <= 100 ? "" : e.education;
    case "occupation":
      return len(v.occupation) >= 2 && len(v.occupation) <= 100 ? "" : e.occupation;
    case "phone":
      return IN_MOBILE_RE.test(v.phone) ? "" : e.phone;
    case "email":
      return isEmail(v.email) ? "" : e.email;
    case "addressLine1":
      return len(v.addressLine1) >= 3 && len(v.addressLine1) <= 120 ? "" : e.addressLine1;
    case "addressLine2":
      return len(v.addressLine2) <= 120 ? "" : e.addressLine2;
    case "pinCode":
      if (isIndia(v.country)) return IN_PIN_RE.test(v.pinCode.trim()) ? "" : e.pinCodeIndia;
      return POSTCODE_RE.test(v.pinCode.trim()) ? "" : e.pinCode;
    case "city":
      return PLACE_RE.test(v.city.trim()) ? "" : e.city;
    case "state":
      return PLACE_RE.test(v.state.trim()) ? "" : e.state;
    case "country":
      return PLACE_RE.test(v.country.trim()) ? "" : e.country;
    case "consent":
      return v.consent ? "" : e.consent;
    default:
      return len(v[field]) <= LONG_ANSWER_MAX ? "" : e.long;
  }
}

export type FranchiseErrors = Partial<Record<FranchiseField, string>>;

/** Field → message for everything the applicant must fix; empty when the form can be sent. */
export function validateFranchise(v: FranchiseValues, now: Date = new Date()): FranchiseErrors {
  const errors: FranchiseErrors = {};
  for (const field of FRANCHISE_FIELDS) {
    const message = franchiseFieldError(field, v, now);
    if (message) errors[field] = message;
  }
  return errors;
}

/** The body for POST /v1/franchise-applications: every answer, whole. `website` is the honeypot's value. */
export function toFranchiseInput(v: FranchiseValues, website = "") {
  const t = (s: string) => s.trim();
  return {
    name: t(v.name),
    dateOfBirth: v.dateOfBirth,
    education: t(v.education),
    occupation: t(v.occupation),
    phone: `+91${v.phone}`,
    email: t(v.email),
    addressLine1: t(v.addressLine1),
    addressLine2: t(v.addressLine2),
    city: t(v.city),
    state: t(v.state),
    country: t(v.country),
    pinCode: t(v.pinCode),
    heardFrom: t(v.heardFrom),
    businessBackground: t(v.businessBackground),
    turnover: t(v.turnover),
    investmentCapacity: t(v.investmentCapacity),
    reason: t(v.reason),
    dedicatedPerson: t(v.dedicatedPerson),
    consent: v.consent,
    website,
  };
}

/** The applicant's contact details as a pre-filled WhatsApp message, for when the API can't take the form. */
export function franchiseWhatsappHref(v: FranchiseValues, phoneDigits: string): string {
  const lines = [
    copy.whatsappIntro,
    `Name: ${v.name.trim()}`,
    `Phone: +91${v.phone}`,
    `Email: ${v.email.trim()}`,
    `Location: ${[v.city.trim(), v.state.trim(), v.country.trim()].filter(Boolean).join(", ")}`,
  ];
  return `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(lines.join("\n"))}`;
}
