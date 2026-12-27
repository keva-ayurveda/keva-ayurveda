/**
 * Yoga courses: shapes returned by the yoga API (`apps/api/src/routes/yoga*.ts`, `apps/api/src/lib/yoga*.ts`) and the
 * client for them. Keva sells the course; the partner delivers it. Change both together. Keep this file brand-neutral.
 *
 * Nothing here is cached: the storefront caches the public reads itself (apps/storefront/src/lib/yoga.ts).
 * The enrol call carries a customer's name, email and phone: never put them in a URL, log or analytics event.
 */

/** Cache tag for the storefront's public yoga reads; purge it when the catalogue changes. ASCII only. */
export const YOGA_TAG = 'yoga';

/** `live` can be bought (when `enrollable`); `coming_soon` is listed without a price or a way to pay. */
export type YogaCourseStatus = 'live' | 'coming_soon' | (string & {});

export interface YogaCourseSummary {
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  status: YogaCourseStatus;
  /** Paise for one month of access, or null while the course has no price. */
  price: number | null;
  /** A live course with a price and a delivery ID. Only then show a way to pay. */
  enrollable: boolean;
}

export interface YogaCatalogCategory {
  slug: string;
  name: string;
  courses: YogaCourseSummary[];
}

export interface YogaCatalog {
  categories: YogaCatalogCategory[];
}

export type YogaCourse = YogaCourseSummary;

export interface YogaSlug {
  slug: string;
  /** ISO date-time. */
  updatedAt: string;
}

// ---------------- Signed-in customer ----------------

/** One course the customer has bought (paid enrolments only). The course itself is delivered by the partner. */
export interface YogaEnrolmentSummary {
  courseSlug: string;
  title: string;
  /** `ended`: paid for, and the months paid are over; the customer can pay again. */
  status: 'active' | 'ended' | 'cancelled';
  /** ISO date-time, or null. */
  paidAt: string | null;
  /** When access ends (or ended), ISO date-time; null when there is no end date. */
  endsAt: string | null;
  /** Paying again is offered now: access has ended or ends within a few days. */
  renewable: boolean;
  /** The partner could not email the login link: show how to set a password. */
  loginEmailFailed: boolean;
}

// ---------------- Enrolment (payment) ----------------

export interface YogaEnrolOrder {
  /** Our payment id; send it back to `verify`. */
  paymentId: string;
  razorpayOrderId: string;
  /** Paise. */
  amount: number;
  currency: string;
  /** Public key id for the checkout widget. */
  keyId: string;
  courseTitle: string;
}

/**
 * What the customer types in the enrol form. Sent to the API, which prices the order from the course: its monthly
 * price times `months` (1 to 12; 1 when left out). A renewal sends only the course and the months: the details given
 * the first time are kept.
 */
export interface YogaEnrolInput {
  courseSlug: string;
  name?: string;
  email?: string;
  phone?: string;
  months?: number;
  /** The "send me booking and payment confirmations" box (first purchase only). */
  whatsappUpdates?: boolean;
}

export interface YogaVerifyInput {
  paymentId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

/** The API answers 202 `{ status: 'pending' }` for a payment that is authorised but not captured yet. */
export interface YogaVerifyResult {
  status: string;
}

type Request = <T>(
  path: string,
  opts?: { bearer?: string; body?: unknown; method?: string },
) => Promise<T>;

const slugPath = (slug: string) => encodeURIComponent(slug);

/** Built by `createStoreApi` with its own `request`, so base URL and error handling are shared. */
export function createYogaApi(request: Request) {
  return {
    // ---- public ----
    /** Categories with their visible courses. Rejects with `status: 404` while the yoga feature is off. */
    catalog: () => request<YogaCatalog>('/v1/yoga/catalog'),
    /** One course. Rejects with `status: 404` when there is none. */
    course: (slug: string) => request<YogaCourse>(`/v1/yoga/courses/${slugPath(slug)}`),
    /** Every visible course slug, for the sitemap. */
    slugs: () => request<YogaSlug[]>('/v1/yoga/slugs'),
    // ---- signed-in customer (Bearer token) ----
    myEnrolments: (bearer: string) => request<YogaEnrolmentSummary[]>('/v1/yoga/me/enrolments', { bearer }),
    /**
     * Start paying for a course; returns the payment order for the checkout widget. Errors by `body.error`:
     * 404 not_found, 400 invalid, 503 prepaid_unavailable / yoga_delivery_unavailable, 409 not_enrollable /
     * already_enrolled / payment_pending / payment_review, 502 payment_gateway_error.
     */
    enrol: (input: YogaEnrolInput, bearer: string) => request<YogaEnrolOrder>('/v1/yoga/enrol', { bearer, body: input }),
    verify: (input: YogaVerifyInput, bearer: string) =>
      request<YogaVerifyResult>('/v1/yoga/enrol/verify', { bearer, body: input }),
  };
}

export type YogaApi = ReturnType<typeof createYogaApi>;
