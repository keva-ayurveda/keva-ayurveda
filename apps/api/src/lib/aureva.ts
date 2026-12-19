/**
 * Client for Aureva Yoga's enrolment API (one JSON POST). Keva sells the course; Aureva delivers it.
 *
 * The key travels in the request body (Aureva's design) and is never logged, returned or put in an
 * error: every `reason` below is a short fixed word. Patient details are not logged here either.
 * Env is read at module load, the same way lib/razorpay.ts does it. Tests inject `fetch`, `url`
 * and `apiKey` and never reach the real service.
 */

const envUrl = process.env.AUREVA_ENROLMENT_URL;
const envKey = process.env.AUREVA_API_KEY;

export const aurevaConfigured: boolean = !!(envUrl && envKey);

export type AurevaResult =
  | { kind: 'enrolled'; courseStatus: 'live' | 'coming_soon'; newUser: boolean }
  | { kind: 'already_enrolled' }
  | { kind: 'rejected'; httpStatus: number; reason: string } // will not succeed on retry
  | { kind: 'retry'; httpStatus: number | null; reason: string }; // may succeed later

export interface AurevaEnrolInput {
  name: string;
  email: string;
  phone: string | null;
  courseId: string;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Turns Aureva's HTTP status and parsed body (null when not JSON) into an outcome. */
export function classifyAurevaResponse(httpStatus: number, body: unknown): AurevaResult {
  if (httpStatus === 200) {
    if (isRecord(body) && body.success === true) {
      if (body.message === 'Already enrolled') return { kind: 'already_enrolled' };
      if (
        body.message === 'Patient enrolled successfully' &&
        typeof body.new_user === 'boolean' &&
        (body.course_status === 'live' || body.course_status === 'coming_soon')
      ) {
        return { kind: 'enrolled', courseStatus: body.course_status, newUser: body.new_user };
      }
    }
    return { kind: 'retry', httpStatus, reason: 'bad_body' };
  }
  if (httpStatus === 400 && isRecord(body) && body.error === 'Unknown course ID') {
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
        patient_name: input.name,
        patient_email: input.email,
        ...(input.phone ? { patient_phone: input.phone } : {}),
        course_id: input.courseId,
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
