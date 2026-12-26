/**
 * Input validation shared by the API (zod schemas), the storefront and the admin.
 *
 * Every rule here is defined once and read by all three, so a value the browser accepts is a value
 * the server accepts, and the two never drift. Three layers:
 *
 * 1. Patterns and limits: the regexes and maximum lengths themselves.
 * 2. Normalisers and checks: `normalizePhoneDigits`, `isValidGstin`, `checkEmail`... pure functions
 *    that return a message (or null when the value is fine). The messages are the neutral defaults;
 *    a storefront with its own copy maps the field to its own text.
 * 3. `INPUT_ATTRS`: the native attributes (type, inputMode, autoComplete, maxLength, pattern) a form
 *    spreads onto an <input>, so the browser enforces the same rule before any script runs.
 *
 * HTML `pattern` attributes are compiled by browsers with the `v` flag, which is stricter than a JS
 * regex literal: inside a character class `-` and `/` must be escaped. Every class below escapes them,
 * so one source serves both the literal and the attribute (see `htmlPattern`).
 *
 * Nothing here is client-specific: Indian formats (mobile, PIN, GSTIN) are the engine's home market,
 * and the international phone rule covers the rest.
 */

// ---- Patterns and limits ----

/**
 * A practical email shape: one `@`, a local part of up to 64 letters, digits or . _ % + ' -, no dot at
 * either end of it or doubled, then at least one dotted domain label and a letters-only top-level
 * domain. Stricter than the browser's own `type=email` check (which takes `a@b`), looser than RFC 5322.
 */
export const EMAIL_RE =
  /^(?!\.)(?!.*\.\.)(?!.*\.@)[A-Za-z0-9._%+'\-]{1,64}@(?:[A-Za-z0-9](?:[A-Za-z0-9\-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,24}$/;
export const EMAIL_MAX = 254;

/** A 10-digit Indian mobile number starts with 6, 7, 8 or 9. */
export const IN_MOBILE_RE = /^[6-9]\d{9}$/;
/** Indian PIN codes are six digits and never start with 0. */
export const IN_PIN_RE = /^[1-9]\d{5}$/;
/** A postcode outside India: 3 to 10 letters, digits, spaces or hyphens. */
export const POSTCODE_RE = /^[A-Za-z0-9][A-Za-z0-9 \-]{2,9}$/;

/** A person's name: letters in any script, spaces, dots, apostrophes and hyphens; 2 to 80 characters. */
export const PERSON_NAME_RE = /^[\p{L}][\p{L}\p{M} .'\-]{1,79}$/u;
export const PERSON_NAME_MAX = 80;
/** The person-name rule with another cap, for the few places whose API allows a longer name (2 to `max` characters). */
export const personNameRe = (max: number = PERSON_NAME_MAX): RegExp =>
  max === PERSON_NAME_MAX ? PERSON_NAME_RE : new RegExp(`^[\\p{L}][\\p{L}\\p{M} .'\\-]{1,${max - 1}}$`, 'u');
/** A city, state or country: letters with the few marks place names use; 2 to 60 characters. */
export const PLACE_RE = /^[\p{L}][\p{L}\p{M} .&'()\-]{1,59}$/u;
export const PLACE_MAX = 60;

/**
 * GSTIN: 2-digit state code + 10-character PAN + entity code + a literal 'Z' + a check character.
 * The 14th character is fixed as 'Z' by the spec, so anything else is a typo, not a variant.
 * `isValidGstin` also verifies the check character.
 */
export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
/** HSN / SAC codes are 4, 6 or 8 digits. */
export const HSN_RE = /^\d{4}(?:\d{2}){0,2}$/;

/** A SKU: letters, digits and . _ / -, no spaces; up to 64 characters. */
export const SKU_RE = /^[A-Za-z0-9][A-Za-z0-9._\/\-]{0,63}$/;
export const SKU_MAX = 64;
/** A discount code as customers type it: letters, digits, hyphens and underscores; 2 to 32 characters. */
export const DISCOUNT_CODE_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]{1,31}$/;
export const DISCOUNT_CODE_MAX = 32;
/** A machine key (a location code, a content block key, a flag): letters, digits and . _ : -, up to 64. */
export const MACHINE_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$/;
export const MACHINE_KEY_MAX = 64;
/** A URL slug or product handle: lowercase letters and digits, single hyphens between words. */
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const SLUG_MAX = 200;

export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** `http://` or `https://`, a host, no whitespace. `new URL()` does the real parse; this is the typing hint. */
export const HTTP_URL_RE = /^https?:\/\/[^\s\/$.?#][^\s]*$/i;
export const URL_MAX = 2000;
export const OTP_RE = /^\d{6}$/;
/** An order number as `formatOrderNumber` writes it: a short letter prefix, a hyphen and digits. */
export const ORDER_NUMBER_RE = /^[A-Za-z]{1,8}-?\d{1,12}$/;
/** Rupees as typed: up to 9 digits, an optional paise part of 1 or 2 digits. */
export const RUPEES_RE = /^\d{1,9}(?:\.\d{1,2})?$/;
export const WHOLE_NUMBER_RE = /^\d+$/;

// ---- Normalisers ----

export function digitsOf(raw: string | null | undefined): string {
  return (raw ?? '').replace(/\D/g, '');
}

/**
 * Phone numbers reach us in every shape people type them: "9876543210", "+91 98765 43210",
 * "098765-43210", "0044 7700 900123". Providers want digits only, country code included.
 * Returns null when the result can't be a valid number rather than sending a malformed one.
 *
 * A bare 10-digit number is read as Indian (our home market) and must then be a mobile (6 to 9
 * first), since every channel that uses it (WhatsApp, SMS, OTP) needs a mobile.
 */
export function normalizePhoneDigits(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = digitsOf(raw);
  if (!digits) return null;
  // 00 international prefix
  if (digits.startsWith('00')) digits = digits.slice(2);
  // Trunk prefix on a domestic number: 0XXXXXXXXXX
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  // Bare 10-digit domestic number: India.
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.length < 11 || digits.length > 15) return null;
  if (digits.startsWith('91') && digits.length === 12 && !IN_MOBILE_RE.test(digits.slice(2))) return null;
  return digits;
}

/** `normalizePhoneDigits` as E.164 ("+919876543210"), the shape orders and profiles store. */
export function normalizePhoneE164(raw: string | null | undefined): string | null {
  const digits = normalizePhoneDigits(raw);
  return digits ? `+${digits}` : null;
}

/**
 * Whatever reaches an Indian mobile field, as the bare 10 digits it holds. The field shows a fixed
 * "+91", but autofill and paste bring "+91 98765 43210", "919876543210", "098765…": a known country
 * code or trunk 0 comes off first, so "+91 98765…" isn't misread as "9198765…".
 */
export function inMobileOf(raw: string): string {
  let d = digitsOf(raw);
  if (d.startsWith('0091')) d = d.slice(4);
  else if (d.length > 10 && d.startsWith('91')) d = d.slice(2);
  else if (d.startsWith('0')) d = d.slice(1);
  return d.slice(0, 10);
}

/** What a phone box with a country picker keeps: India's 10 digits, elsewhere up to 12 digits. */
export function nationalDigitsOf(raw: string, countryCode: string): string {
  if (countryCode === '91') return inMobileOf(raw);
  return digitsOf(raw).replace(/^0+/, '').slice(0, 12);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function normalizeGstin(raw: string): string {
  return raw.replace(/\s+/g, '').toUpperCase();
}

/** "Ashwagandha Churna (100 g)" → "ashwagandha-churna-100-g"; accents folded, nothing else kept. */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX);
}

/** Rupees as typed ("1,299.50", "₹ 499") → paise, or null when blank or not an amount. */
export function paiseFromRupees(raw: string): number | null {
  const text = raw.replace(/[₹,\s]/g, '');
  if (!RUPEES_RE.test(text)) return null;
  return Math.round(Number(text) * 100);
}

// ---- Checks (a message, or null when the value is fine) ----

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The GSTIN check character (position 15) is a mod-36 Luhn variant over the first 14: alternate
 * weights 1 and 2, the product's two base-36 digits summed. Catches the typo the shape check can't.
 */
export function gstinChecksumOk(gstin: string): boolean {
  if (gstin.length !== 15) return false;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const value = GSTIN_CHARS.indexOf(gstin[i]!);
    if (value < 0) return false;
    const product = value * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36] === gstin[14];
}

export function isValidGstin(raw: string): boolean {
  const gstin = normalizeGstin(raw);
  return GSTIN_RE.test(gstin) && gstinChecksumOk(gstin);
}

export function isEmail(raw: string): boolean {
  const email = raw.trim();
  return email.length <= EMAIL_MAX && EMAIL_RE.test(email);
}

/** A calendar date that exists, as YYYY-MM-DD. */
export function isRealIsoDate(iso: string): boolean {
  if (!ISO_DATE_RE.test(iso)) return false;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === iso;
}

export function isHttpUrl(raw: string, opts: { https?: boolean } = {}): boolean {
  const text = raw.trim();
  if (!text || text.length > URL_MAX || /\s/.test(text)) return false;
  try {
    const url = new URL(text);
    if (opts.https) return url.protocol === 'https:';
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/** The neutral default messages. Plain, specific about the fix, no exclamation marks. */
export const VALIDATION_MESSAGES = {
  required: 'This field is required.',
  tooShort: (min: number) => `Enter at least ${min} characters.`,
  tooLong: (max: number) => `Keep this under ${max} characters.`,
  email: 'Enter a valid email address, like name@example.com.',
  inMobile: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.',
  phoneIntl: 'Enter a valid phone number for the chosen country.',
  pincode: 'Enter a valid 6-digit PIN code.',
  postcode: 'Enter a valid postcode.',
  personName: 'Enter a name using letters only, 2 to 80 characters.',
  place: 'Use letters only, 2 to 60 characters.',
  gstin: 'Enter a valid 15-character GSTIN, like 22AAAAA0000A1Z5.',
  pan: 'Enter a valid 10-character PAN, like AAAAA0000A.',
  hsn: 'Enter a 4, 6 or 8-digit HSN code.',
  sku: 'Use letters, digits, dots, dashes, slashes or underscores, up to 64 characters.',
  discountCode: 'Use letters, digits, hyphens or underscores, 2 to 32 characters.',
  machineKey: 'Use letters, digits, dots, colons, hyphens or underscores, up to 64 characters.',
  slug: 'Use lowercase letters, digits and single hyphens, like summer-sale.',
  url: 'Enter a full web address starting with http:// or https://.',
  httpsUrl: 'Enter a full web address starting with https://.',
  date: 'Enter a real date.',
  dateMin: (min: string) => `Choose a date on or after ${min}.`,
  dateMax: (max: string) => `Choose a date on or before ${max}.`,
  rupees: 'Enter an amount in rupees, like 499 or 499.50.',
  min: (min: string) => `Enter ${min} or more.`,
  max: (max: string) => `Enter ${max} or less.`,
  wholeNumber: 'Enter a whole number.',
  otp: 'Enter the 6-digit code.',
  orderNumber: 'Enter the order number as it appears on your confirmation, like ORD-1001.',
} as const;

const M = VALIDATION_MESSAGES;

/** A message about `value`, or null. Every check is lenient about surrounding whitespace. */
export type Problem = string | null;

export interface TextOptions {
  required?: boolean;
  min?: number;
  max?: number;
}

/** Free text: trimmed, within its length limits. `required` means a whitespace-only value fails too. */
export function checkText(value: string, { required = true, min = 1, max }: TextOptions = {}): Problem {
  const text = value.trim();
  if (!text) return required ? M.required : null;
  if (text.length < min) return M.tooShort(min);
  if (max !== undefined && text.length > max) return M.tooLong(max);
  return null;
}

export function checkEmail(value: string, { required = true } = {}): Problem {
  const email = value.trim();
  if (!email) return required ? M.required : null;
  if (email.length > EMAIL_MAX) return M.tooLong(EMAIL_MAX);
  return EMAIL_RE.test(email) ? null : M.email;
}

/** The bare 10 digits an Indian mobile field holds (see `inMobileOf`). */
export function checkINMobile(value: string, { required = true } = {}): Problem {
  const digits = value.trim();
  if (!digits) return required ? M.required : null;
  return IN_MOBILE_RE.test(digits) ? null : M.inMobile;
}

/**
 * A phone box with a country picker: `national` is the number without the code. India: a mobile.
 * Elsewhere: 6 to 12 digits, 11 to 15 with the code, which is what `normalizePhoneDigits` accepts.
 */
export function checkPhone(national: string, countryCode: string, { required = true } = {}): Problem {
  const digits = national.trim();
  if (!digits) return required ? M.required : null;
  if (countryCode === '91') return IN_MOBILE_RE.test(digits) ? null : M.inMobile;
  const whole = countryCode.length + digits.length;
  return /^\d{6,12}$/.test(digits) && whole >= 11 && whole <= 15 ? null : M.phoneIntl;
}

/** Any phone as typed, with or without a country code (admin fields, where the format is free). */
export function checkPhoneAny(value: string, { required = true } = {}): Problem {
  const text = value.trim();
  if (!text) return required ? M.required : null;
  return normalizePhoneDigits(text) ? null : M.phoneIntl;
}

export function checkPincode(value: string, { required = true } = {}): Problem {
  const pin = value.trim();
  if (!pin) return required ? M.required : null;
  return IN_PIN_RE.test(pin) ? null : M.pincode;
}

/** An Indian PIN when `india`, otherwise any ordinary postcode. */
export function checkPostcode(value: string, india: boolean, { required = true } = {}): Problem {
  if (india) return checkPincode(value, { required });
  const code = value.trim();
  if (!code) return required ? M.required : null;
  return POSTCODE_RE.test(code) ? null : M.postcode;
}

export function checkPersonName(value: string, { required = true, max = PERSON_NAME_MAX } = {}): Problem {
  const name = value.trim();
  if (!name) return required ? M.required : null;
  return personNameRe(max).test(name) ? null : M.personName;
}

export function checkPlace(value: string, { required = true } = {}): Problem {
  const place = value.trim();
  if (!place) return required ? M.required : null;
  return PLACE_RE.test(place) ? null : M.place;
}

export function checkGstin(value: string, { required = false } = {}): Problem {
  const gstin = normalizeGstin(value);
  if (!gstin) return required ? M.required : null;
  return isValidGstin(gstin) ? null : M.gstin;
}

export function checkPan(value: string, { required = false } = {}): Problem {
  const pan = value.replace(/\s+/g, '').toUpperCase();
  if (!pan) return required ? M.required : null;
  return PAN_RE.test(pan) ? null : M.pan;
}

export function checkHsn(value: string, { required = false } = {}): Problem {
  const hsn = value.trim();
  if (!hsn) return required ? M.required : null;
  return HSN_RE.test(hsn) ? null : M.hsn;
}

export function checkSku(value: string, { required = false } = {}): Problem {
  const sku = value.trim();
  if (!sku) return required ? M.required : null;
  return SKU_RE.test(sku) ? null : M.sku;
}

export function checkDiscountCode(value: string, { required = true } = {}): Problem {
  const code = value.trim();
  if (!code) return required ? M.required : null;
  return DISCOUNT_CODE_RE.test(code) ? null : M.discountCode;
}

export function checkMachineKey(value: string, { required = true } = {}): Problem {
  const key = value.trim();
  if (!key) return required ? M.required : null;
  return MACHINE_KEY_RE.test(key) ? null : M.machineKey;
}

export function checkSlug(value: string, { required = true, max = SLUG_MAX } = {}): Problem {
  const slug = value.trim();
  if (!slug) return required ? M.required : null;
  if (slug.length > max) return M.tooLong(max);
  return SLUG_RE.test(slug) ? null : M.slug;
}

export function checkUrl(value: string, { required = false, https = false } = {}): Problem {
  const url = value.trim();
  if (!url) return required ? M.required : null;
  return isHttpUrl(url, { https }) ? null : https ? M.httpsUrl : M.url;
}

export interface DateOptions {
  required?: boolean;
  /** YYYY-MM-DD, inclusive. */
  min?: string;
  max?: string;
}

export function checkIsoDate(value: string, { required = true, min, max }: DateOptions = {}): Problem {
  const date = value.trim();
  if (!date) return required ? M.required : null;
  if (!isRealIsoDate(date)) return M.date;
  if (min && date < min) return M.dateMin(min);
  if (max && date > max) return M.dateMax(max);
  return null;
}

export interface AmountOptions {
  required?: boolean;
  /** Paise, inclusive. */
  minPaise?: number;
  maxPaise?: number;
}

const rupeesLabel = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** Rupees as typed into a money field. */
export function checkRupees(value: string, { required = true, minPaise, maxPaise }: AmountOptions = {}): Problem {
  const text = value.replace(/[₹,\s]/g, '');
  if (!text) return required ? M.required : null;
  const paise = paiseFromRupees(text);
  if (paise === null) return M.rupees;
  if (minPaise !== undefined && paise < minPaise) return M.min(rupeesLabel(minPaise));
  if (maxPaise !== undefined && paise > maxPaise) return M.max(rupeesLabel(maxPaise));
  return null;
}

export interface WholeNumberOptions {
  required?: boolean;
  min?: number;
  max?: number;
}

/** A whole number as typed (a quantity, a count of days, a position). */
export function checkWholeNumber(value: string, { required = true, min, max }: WholeNumberOptions = {}): Problem {
  const text = value.trim();
  if (!text) return required ? M.required : null;
  if (!/^-?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) return M.wholeNumber;
  const n = Number(text);
  if (min !== undefined && n < min) return M.min(String(min));
  if (max !== undefined && n > max) return M.max(String(max));
  return null;
}

export function checkOtp(value: string): Problem {
  return OTP_RE.test(value.trim()) ? null : M.otp;
}

export function checkOrderNumber(value: string, { required = true } = {}): Problem {
  const number = value.trim();
  if (!number) return required ? M.required : null;
  return ORDER_NUMBER_RE.test(number) ? null : M.orderNumber;
}

/** An email address or a phone number, as an order lookup takes either. */
export function checkEmailOrPhone(value: string, { required = true } = {}): Problem {
  const text = value.trim();
  if (!text) return required ? M.required : null;
  if (isEmail(text) || normalizePhoneDigits(text)) return null;
  return text.includes('@') ? M.email : M.phoneIntl;
}

// ---- Native input attributes ----

/** A regex's source as an HTML `pattern` value: the browser adds its own `^(?:` and `)$`. */
export function htmlPattern(re: RegExp): string {
  return re.source.replace(/^\^/, '').replace(/\$$/, '');
}

/**
 * Attribute bundles for an <input>, spread onto the element: `<input {...INPUT_ATTRS.email} />`. They
 * give the right keyboard on phones, the right autofill, a hard length cap and a `pattern` the
 * browser checks itself. A form that validates in script keeps them too: they cost nothing and stop
 * over-long or wrongly typed values before they are sent.
 */
export const INPUT_ATTRS = {
  email: {
    type: 'email',
    inputMode: 'email',
    autoComplete: 'email',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: EMAIL_MAX,
    pattern: htmlPattern(EMAIL_RE),
  },
  /** The bare 10 digits, with a fixed "+91" shown beside the field. */
  inMobile: {
    type: 'tel',
    inputMode: 'numeric',
    autoComplete: 'tel-national',
    maxLength: 10,
    pattern: htmlPattern(IN_MOBILE_RE),
  },
  /** A phone number in any shape, country code included (admin fields). */
  phone: {
    type: 'tel',
    inputMode: 'tel',
    autoComplete: 'tel',
    maxLength: 20,
  },
  pincode: {
    type: 'text',
    inputMode: 'numeric',
    autoComplete: 'postal-code',
    maxLength: 6,
    pattern: htmlPattern(IN_PIN_RE),
  },
  postcode: {
    type: 'text',
    autoComplete: 'postal-code',
    maxLength: 10,
    pattern: htmlPattern(POSTCODE_RE),
  },
  personName: {
    type: 'text',
    autoComplete: 'name',
    autoCapitalize: 'words',
    maxLength: PERSON_NAME_MAX,
    pattern: htmlPattern(PERSON_NAME_RE),
  },
  place: {
    type: 'text',
    autoCapitalize: 'words',
    maxLength: PLACE_MAX,
    pattern: htmlPattern(PLACE_RE),
  },
  gstin: {
    type: 'text',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: 15,
    pattern: htmlPattern(GSTIN_RE),
  },
  pan: {
    type: 'text',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: 10,
    pattern: htmlPattern(PAN_RE),
  },
  hsn: {
    type: 'text',
    inputMode: 'numeric',
    maxLength: 8,
    pattern: htmlPattern(HSN_RE),
  },
  sku: {
    type: 'text',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: SKU_MAX,
    pattern: htmlPattern(SKU_RE),
  },
  discountCode: {
    type: 'text',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    autoComplete: 'off',
    spellCheck: false,
    maxLength: DISCOUNT_CODE_MAX,
    pattern: htmlPattern(DISCOUNT_CODE_RE),
  },
  machineKey: {
    type: 'text',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: MACHINE_KEY_MAX,
    pattern: htmlPattern(MACHINE_KEY_RE),
  },
  slug: {
    type: 'text',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: SLUG_MAX,
    pattern: htmlPattern(SLUG_RE),
  },
  url: {
    type: 'url',
    inputMode: 'url',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: URL_MAX,
    pattern: 'https?://[^\\s\\/$.?#][^\\s]*',
  },
  httpsUrl: {
    type: 'url',
    inputMode: 'url',
    autoCapitalize: 'none',
    autoCorrect: 'off',
    spellCheck: false,
    maxLength: URL_MAX,
    pattern: 'https://[^\\s\\/$.?#][^\\s]*',
  },
  otp: {
    type: 'text',
    inputMode: 'numeric',
    autoComplete: 'one-time-code',
    maxLength: 6,
    pattern: htmlPattern(OTP_RE),
  },
  /** Rupees with optional paise, as text so the browser never rounds or rejects "499.50". */
  rupees: {
    type: 'text',
    inputMode: 'decimal',
    autoComplete: 'off',
    maxLength: 14,
    pattern: '[0-9]{1,9}([.][0-9]{1,2})?',
  },
  wholeNumber: {
    type: 'text',
    inputMode: 'numeric',
    autoComplete: 'off',
    pattern: htmlPattern(WHOLE_NUMBER_RE),
  },
  orderNumber: {
    type: 'text',
    autoCapitalize: 'characters',
    autoCorrect: 'off',
    autoComplete: 'off',
    spellCheck: false,
    maxLength: 24,
    pattern: htmlPattern(ORDER_NUMBER_RE),
  },
  /** A short free-text line (a title, an address line). */
  line: { type: 'text', maxLength: 200 },
  /** A paragraph (a note, a message). */
  note: { maxLength: 2000 },
} as const;
