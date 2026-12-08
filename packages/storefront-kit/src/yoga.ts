/**
 * Yoga courses and the free 21-day challenge: shapes returned by the yoga API
 * (`apps/api/src/routes/yoga*.ts`, `apps/api/src/lib/yoga*.ts`) and the client for them.
 * Change both together. Keep this file brand-neutral.
 *
 * Nothing here is cached: the storefront caches the public reads itself (apps/storefront/src/lib/yoga.ts).
 * The challenge calls carry health data: never put their bodies or answers in a URL, log or analytics event.
 */

/** Cache tag for the storefront's public yoga reads; purge it when the catalogue changes. ASCII only. */
export const YOGA_TAG = 'yoga';

/** `live` can be bought (when `enrollable`); `coming_soon` is listed without a price or a way to pay. */
export type YogaCourseStatus = 'live' | 'coming_soon' | (string & {});

export interface YogaPriceFrom {
  /** Paise. */
  amount: number;
  /** Length of access this price buys. */
  accessDays: number;
}

export interface YogaCourseSummary {
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  status: YogaCourseStatus;
  /** A live course with a ready lesson and an active price. Only then show a way to pay. */
  enrollable: boolean;
  priceFrom: YogaPriceFrom | null;
}

export interface YogaCatalogCategory {
  slug: string;
  name: string;
  courses: YogaCourseSummary[];
}

export interface YogaCatalog {
  categories: YogaCatalogCategory[];
}

export type YogaLessonStatus = 'ready' | 'coming_soon' | (string & {});

/** A day in the public course page: no video fields, ever. */
export interface YogaPublicLesson {
  dayNumber: number;
  title: string | null;
  status: YogaLessonStatus;
}

export interface YogaPriceOption {
  id: string;
  label: string;
  /** Paise. */
  amount: number;
  accessDays: number;
}

export interface YogaCourse extends YogaCourseSummary {
  lessons: YogaPublicLesson[];
  /** Active options only, in display order. */
  priceOptions: YogaPriceOption[];
}

export interface YogaSlug {
  slug: string;
  /** ISO date-time. */
  updatedAt: string;
}

// ---------------- Signed-in learner ----------------

/**
 * One course the learner has bought. The API leaves out `pending` enrolments (a payment that was
 * started and not finished), so every item here is paid for; `usable` says whether access is running now.
 */
export interface YogaEnrolmentSummary {
  courseSlug: string;
  title: string;
  usable: boolean;
  /** ISO date-time, or null. */
  endsAt: string | null;
  completedDays: number;
  lengthDays: number | null;
}

/** `done` completed; `open` can be watched now; `waiting` opens later (see `opensAt`); `locked` is behind an earlier day. */
export type YogaLessonState = 'done' | 'open' | 'waiting' | 'locked' | 'coming_soon';

export interface YogaLearnerDay {
  dayNumber: number;
  title: string | null;
  state: YogaLessonState;
  /** ISO date-time while `waiting`, else null. */
  opensAt: string | null;
}

export interface YogaLearnerCourse {
  /** Null when the learner has no enrolment in this course. */
  enrolment: { usable: boolean; endsAt: string | null } | null;
  days: YogaLearnerDay[];
}

export interface YogaLesson {
  dayNumber: number;
  title: string | null;
  state: YogaLessonState;
  /** Null when videos are switched off or this lesson has none. */
  video: { provider: string; ref: string } | null;
}

export interface YogaCompleteResult {
  days: YogaLearnerDay[];
}

// ---------------- Enrolment (payment) ----------------

export interface YogaEnrolOrder {
  /** Our payment id; send it back to `verifyEnrolment`. */
  paymentId: string;
  razorpayOrderId: string;
  /** Paise. */
  amount: number;
  currency: string;
  /** Public key id for the checkout widget. */
  keyId: string;
  courseTitle: string;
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
  endsAt?: string | null;
}

// ---------------- 21-day challenge ----------------

export const CHALLENGE_LEVELS = ['seedling', 'sapling', 'warrior', 'phoenix'] as const;
export type YogaChallengeLevel = (typeof CHALLENGE_LEVELS)[number];

/** Question id to the 0-based index of the chosen option. At most 10 answers. Health data. */
export type YogaQuizAnswers = Record<string, number>;

export type YogaChallengeDayState = 'completed' | 'today' | 'skipped' | 'upcoming';

export interface YogaChallengeView {
  run: { id: string; level: string; startedOn: string; finished: boolean } | null;
  /** 1 to 21, or null when there is no run or it is finished. */
  today: number | null;
  calendar: { dayNumber: number; state: YogaChallengeDayState }[];
}

export interface YogaCheckinInput {
  /** 1 to 5. */
  mood: number;
  /** 1 to 5. */
  energy: number;
  /** 0 to 20. */
  waterGlasses: number;
  /** 0 to 24. */
  sleepHours: number;
  /** Up to 500 characters. */
  dietNote?: string;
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
    /** One course with its day list and active price options. Rejects with `status: 404` when there is none. */
    course: (slug: string) => request<YogaCourse>(`/v1/yoga/courses/${slugPath(slug)}`),
    /** Every visible course slug, for the sitemap. */
    slugs: () => request<YogaSlug[]>('/v1/yoga/slugs'),
    /** The suggested challenge level for quiz answers. Nothing is stored. */
    recommendLevel: (quizAnswers: YogaQuizAnswers) =>
      request<{ level: YogaChallengeLevel }>('/v1/yoga/challenge/recommend', { body: { quizAnswers } }),

    // ---- signed-in learner (Bearer token) ----
    myEnrolments: (bearer: string) => request<YogaEnrolmentSummary[]>('/v1/yoga/me/enrolments', { bearer }),
    myCourse: (slug: string, bearer: string) =>
      request<YogaLearnerCourse>(`/v1/yoga/me/courses/${slugPath(slug)}`, { bearer }),
    /** One lesson. 403 `no_access` or `locked` when it cannot be opened. */
    lesson: (slug: string, day: number, bearer: string) =>
      request<YogaLesson>(`/v1/yoga/me/courses/${slugPath(slug)}/days/${day}`, { bearer }),
    /** Mark a day done. Send `watched: true` once the video was played to the end. */
    completeLesson: (slug: string, day: number, bearer: string, watched?: boolean) =>
      request<YogaCompleteResult>(`/v1/yoga/me/courses/${slugPath(slug)}/days/${day}/complete`, {
        bearer,
        body: watched === undefined ? {} : { watched },
      }),
    /** Start paying for a price option; returns the payment order for the checkout widget. */
    enrol: (priceOptionId: string, bearer: string) =>
      request<YogaEnrolOrder>('/v1/yoga/enrol', { bearer, body: { priceOptionId } }),
    verifyEnrolment: (input: YogaVerifyInput, bearer: string) =>
      request<YogaVerifyResult>('/v1/yoga/enrol/verify', { bearer, body: input }),

    // ---- free challenge (Bearer token) ----
    challenge: (bearer: string) => request<YogaChallengeView>('/v1/yoga/me/challenge', { bearer }),
    /** Ends any open run and starts a new one. */
    startChallenge: (level: YogaChallengeLevel, bearer: string, quizAnswers?: YogaQuizAnswers) =>
      request<YogaChallengeView>('/v1/yoga/me/challenge', {
        bearer,
        body: quizAnswers ? { level, quizAnswers } : { level },
      }),
    /** Today's check-in. 404 `no_challenge`, 409 `finished`. */
    checkin: (input: YogaCheckinInput, bearer: string) =>
      request<YogaChallengeView>('/v1/yoga/me/challenge/checkin', { bearer, body: input }),
  };
}

export type YogaApi = ReturnType<typeof createYogaApi>;
