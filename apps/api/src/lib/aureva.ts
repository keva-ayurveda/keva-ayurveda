/**
 * Client for Aureva Yoga's enrolment API, version 2.1 (one JSON POST per action). Keva sells the course; Aureva
 * delivers it. `enroll` is called after every captured payment, the first and each renewal: it opens or extends
 * access for the months paid. `remove` ends access at once (a refund). Access also ends by itself when no renewal
 * arrives, so nothing is called then.
 *
 * The key travels in the request body (Aureva's design) and is never logged, returned or put in an
 * error: every `reason` below is a short fixed word. Patient details are not logged here either.
 * Env is read at module load, the same way lib/razorpay.ts does it. Tests inject `fetch`, `url`
 * and `apiKey` and never reach the real service.
 */

const envUrl = process.env.AUREVA_ENROLMENT_URL;
const envKey = process.env.AUREVA_API_KEY;
const envCoursesUrl = process.env.AUREVA_COURSES_URL;

export const aurevaConfigured: boolean = !!(envUrl && envKey);

export type AurevaResult =
  | {
      kind: 'enrolled';
      /** True for "Access extended" (a renewal, or a repeat of a call that already worked). */
      extended: boolean;
      courseStatus: 'live' | 'coming_soon' | null;
      newUser: boolean | null;
      /** When access ends at Aureva, as an ISO date-time; null for a course with no end date. */
      accessEndsAt: string | null;
      /** Whether Aureva's login email went out; null when the answer does not say (a renewal sends none). */
      emailSent: boolean | null;
    }
  | { kind: 'already_enrolled' }
  | { kind: 'rejected'; httpStatus: number; reason: string } // will not succeed on retry
  | { kind: 'retry'; httpStatus: number | null; reason: string }; // may succeed later

export interface AurevaEnrolInput {
  name: string;
  email: string;
  phone: string | null;
  courseId: string;
  /** Months this payment covers, 1 to 12. */
  months: number;
  /** Rupees, not paise. */
  amountPaid: number | null;
  /** The gateway's payment id: lets Aureva see a repeated call as the same payment. */
  paymentId: string | null;
}

export const MONTHS_MIN = 1;
export const MONTHS_MAX = 12;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Turns Aureva's HTTP status and parsed body (null when not JSON) into an outcome. */
export function classifyAurevaResponse(httpStatus: number, body: unknown): AurevaResult {
  if (httpStatus === 200) {
    if (isRecord(body) && body.success === true) {
      if (body.message === 'Already enrolled') return { kind: 'already_enrolled' };
      const extended = body.message === 'Access extended';
      if (extended || body.message === 'Patient enrolled successfully') {
        const ends = typeof body.access_ends_at === 'string' && !Number.isNaN(Date.parse(body.access_ends_at));
        return {
          kind: 'enrolled',
          extended,
          courseStatus: body.course_status === 'live' || body.course_status === 'coming_soon' ? body.course_status : null,
          newUser: typeof body.new_user === 'boolean' ? body.new_user : null,
          accessEndsAt: ends ? (body.access_ends_at as string) : null,
          emailSent: typeof body.email_sent === 'boolean' ? body.email_sent : null,
        };
      }
    }
    return { kind: 'retry', httpStatus, reason: 'bad_body' };
  }
  if (httpStatus === 400 && isRecord(body) && (body.error === 'Unknown course ID' || Array.isArray(body.valid_course_ids))) {
    return { kind: 'rejected', httpStatus, reason: 'unknown_course' };
  }
  if (httpStatus === 401) return { kind: 'rejected', httpStatus, reason: 'unauthorized' };
  if (httpStatus === 408 || httpStatus === 429 || httpStatus >= 500) {
    return { kind: 'retry', httpStatus, reason: `http_${httpStatus}` };
  }
  if (httpStatus >= 400 && httpStatus < 500) return { kind: 'rejected', httpStatus, reason: `http_${httpStatus}` };
  return { kind: 'retry', httpStatus, reason: `http_${httpStatus}` };
}

export async function enrolAtAureva(
  input: AurevaEnrolInput,
  deps: { fetch?: typeof fetch; url?: string; apiKey?: string; timeoutMs?: number } = {},
): Promise<AurevaResult> {
  const url = deps.url ?? envUrl;
  const apiKey = deps.apiKey ?? envKey;
  if (!url || !apiKey) return { kind: 'rejected', httpStatus: 0, reason: 'not_configured' };

  const doFetch = deps.fetch ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 10_000);
  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        action: 'enroll',
        patient_name: input.name,
        patient_email: input.email,
        ...(input.phone ? { patient_phone: input.phone } : {}),
        course_id: input.courseId,
        months: input.months,
        ...(input.amountPaid !== null ? { amount_paid: input.amountPaid } : {}),
        ...(input.paymentId ? { payment_id: input.paymentId } : {}),
      }),
      signal: controller.signal,
    });
    let body: unknown = null;
    try {
      body = JSON.parse(await res.text());
    } catch {
      body = null;
    }
    return classifyAurevaResponse(res.status, body);
  } catch (err) {
    const aborted = controller.signal.aborted || (err instanceof Error && err.name === 'AbortError');
    return { kind: 'retry', httpStatus: null, reason: aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

export type AurevaRemoveResult =
  | { kind: 'removed' } // "Access removed" or "Access already ended"
  | { kind: 'not_enrolled' } // 404: this patient was not enrolled in this course through Keva
  | { kind: 'conflict' } // 409: the patient may also have access directly from Aureva; nothing was changed
  | { kind: 'failed'; reason: string };

/** Turns the answer to a `remove` call into an outcome. Every reason is a short fixed word. */
export function classifyAurevaRemove(httpStatus: number, body: unknown): AurevaRemoveResult {
  if (httpStatus === 200) return isRecord(body) && body.success === false ? { kind: 'failed', reason: 'bad_body' } : { kind: 'removed' };
  if (httpStatus === 404) return { kind: 'not_enrolled' };
  if (httpStatus === 409) return { kind: 'conflict' };
  if (httpStatus === 401) return { kind: 'failed', reason: 'unauthorized' };
  return { kind: 'failed', reason: `http_${httpStatus}` };
}

/** Ends a patient's access to one course at once (a refund). Progress is kept at Aureva. */
export async function removeAtAureva(
  input: { email: string; courseId: string },
  deps: { fetch?: typeof fetch; url?: string; apiKey?: string; timeoutMs?: number } = {},
): Promise<AurevaRemoveResult> {
  const url = deps.url ?? envUrl;
  const apiKey = deps.apiKey ?? envKey;
  if (!url || !apiKey) return { kind: 'failed', reason: 'not_configured' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 10_000);
  try {
    const res = await (deps.fetch ?? fetch)(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, action: 'remove', patient_email: input.email, course_id: input.courseId }),
      signal: controller.signal,
    });
    let body: unknown = null;
    try {
      body = JSON.parse(await res.text());
    } catch {
      body = null;
    }
    return classifyAurevaRemove(res.status, body);
  } catch (err) {
    const aborted = controller.signal.aborted || (err instanceof Error && err.name === 'AbortError');
    return { kind: 'failed', reason: aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** One course in Aureva's public list (`AUREVA_COURSES_URL`, no key). */
export interface AurevaCourse {
  courseId: string;
  name: string;
  subtitle: string | null;
  description: string | null;
  status: 'live' | 'coming_soon';
  days: number | null;
  /** Rupees per month on Aureva's own site; null while unpriced. */
  pricePerMonth: number | null;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const posInt = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

/** Reads Aureva's course list; entries without a usable id, name or status are dropped. Null when the body is not a list. */
export function parseAurevaCourses(body: unknown): AurevaCourse[] | null {
  if (!isRecord(body) || !Array.isArray(body.courses)) return null;
  const out: AurevaCourse[] = [];
  for (const c of body.courses) {
    if (!isRecord(c)) continue;
    const courseId = str(c.course_id);
    const name = str(c.name);
    if (!courseId || !/^[a-z0-9_]{1,64}$/.test(courseId) || !name) continue;
    if (c.status !== 'live' && c.status !== 'coming_soon') continue;
    out.push({
      courseId,
      name,
      subtitle: str(c.subtitle),
      description: str(c.description),
      status: c.status,
      days: posInt(c.days),
      pricePerMonth: posInt(c.aureva_price_inr_per_month),
    });
  }
  return out;
}

export const aurevaCoursesConfigured: boolean = !!envCoursesUrl;

/** Aureva's live course list, or null when it is not configured, unreachable or not a list. */
export async function fetchAurevaCourses(
  deps: { fetch?: typeof fetch; url?: string; timeoutMs?: number } = {},
): Promise<AurevaCourse[] | null> {
  const url = deps.url ?? envCoursesUrl;
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? 15_000);
  try {
    const res = await (deps.fetch ?? fetch)(url, { headers: { accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) return null;
    return parseAurevaCourses(JSON.parse(await res.text()));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
