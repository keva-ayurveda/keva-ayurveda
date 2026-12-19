# Yoga: sell on Keva, deliver on Aureva — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the existing yoga module into a selling-only module: Keva lists courses and takes a one-time Razorpay payment, then enrols the patient at Aureva Yoga through Aureva's API; lessons, progress and the challenge are removed, the admin gets Courses and Payments tabs, and the yoga pages are redesigned.

**Architecture:** The version 1 payment path (order, verify, webhook, reconciliation) stays. A new Aureva client and a "send enrolment" step run after a payment is confirmed; the outcome is stored on the enrolment row and a background job retries. Price moves from `yoga_price_options` to one `price` column on the course. Lesson, progress and challenge code and tables are deleted in one migration at the end, after nothing references them.

**Tech Stack:** TypeScript, Fastify, Drizzle + Postgres (Supabase), zod, `node:test` via `tsx --test`, Next.js storefront (Tailwind, shadcn), Vite admin SPA, Razorpay.

**Spec:** `docs/plans/2026-12-16-yoga-aureva-integration.md` (read it first; its "Aureva API reference" section has the request, the four answers and the 54 course IDs).

## Global Constraints

- Work on a new branch `feature/yoga-aureva` cut from `main`. **Do not commit or push until the user asks**; when asked, push the branch and open a PR, never push `main`. Each task ends with a checkpoint (tests green), not a commit.
- The Aureva API key never appears in the repo, a test, a log line, an error message or a browser bundle. Tests use the literal `test-key`.
- No test or script may call Aureva's real URL. The client takes an injectable `fetch`.
- Patient name, email, phone and the course a patient bought never go to logs, analytics events, ad pixels or URLs. Log ids only (`enrolmentId`, `yogaPaymentId`).
- The amount charged comes only from `yoga_courses.price` on the API. The browser never sends an amount.
- Money is integer paise.
- Yoga code stays in yoga-only files. Every line added to an engine file carries the comment `yoga (client module, see YOGA.md)` and is listed in `YOGA.md`. Do not edit `apps/api/src/lib/razorpay.ts`.
- Flags stay: `yoga_courses` (pages), `yoga_payments` (buying). Both default off.
- Storefront UI: run the `ui-ux-pro-max` skill before writing UI, follow `docs/design-system.md`, add primitives through the shadcn MCP/CLI, and check 360 px width, 4.5:1 contrast, focus rings, 44 px touch targets and reduced motion before finishing.
- Customer-facing copy names "Aureva Yoga" as the provider of the course. No access dates anywhere.
- Commands: one API test file `cd apps/api && npx tsx --test src/<file>.test.ts`; everything CI runs `npx pnpm@9.15.9 check` (typecheck, lint, test, boundaries).

## Review Focus

1. **Verify call and webhook confirm the same payment at the same moment** → exactly one request goes to Aureva (Task 4, claim test).
2. **Customer pays, closes the tab before verify, presses Enrol again after 15 minutes** → no second Razorpay order; the first payment is confirmed (Task 5).
3. **Aureva answers 200 with a body that is not the documented JSON (HTML, empty, `success: false`)** → treated as "try again", never a crash and never "enrolled" (Task 2).
4. **Email typed with capitals, spaces or a trailing space; phone typed as `+91 98765 43210`, `09876543210` or a foreign number** → email trimmed and lower-cased, invalid email refused; Indian phone sent as 10 digits, foreign phone as digits with country code (Task 3).
5. **Price removed or set to zero, or course switched to coming soon, while the customer has the page open** → Enrol answers `409 not_enrollable`, no order made (Task 5).

---

## File structure

| File | Responsibility |
|---|---|
| `apps/api/src/lib/aureva.ts` (new) | HTTP client for Aureva's enrolment API; answer classification |
| `apps/api/src/lib/yoga-aureva.ts` (new) | Pure rules (retry schedule, outcome to column patch, phone) and `sendEnrolmentToAureva` |
| `apps/api/src/lib/yoga-razorpay.ts` (new) | `fetchOrderPayments`: payments of one Razorpay order (yoga-owned, so `razorpay.ts` stays untouched) |
| `apps/api/src/jobs/yoga-aureva.ts` (new) | Retry job |
| `apps/api/src/lib/yoga.ts` | Trimmed to enrol/verify request bodies |
| `apps/api/src/lib/yoga-course.ts` | `toCourseSummary` on price and Aureva ID |
| `apps/api/src/lib/yoga-payments.ts` | Confirmation without access windows; triggers the Aureva send |
| `apps/api/src/lib/yoga-admin.ts`, `routes/admin-yoga.ts` | Courses, payments list, resend, cancel |
| `apps/api/src/routes/yoga.ts`, `yoga-enrol.ts` | Catalogue, course, my enrolments, enrol, verify |
| `packages/db/src/schema-yoga.ts`, `migrations/0013_yoga_aureva.sql`, `sql/05_yoga.sql` | Schema |
| `packages/storefront-kit/src/yoga.ts` | Client types and calls |
| `apps/storefront/src/app/yoga/*`, `components/yoga/*`, `content/yoga.ts` | Pages |
| `apps/admin/src/pages/yoga/*`, `lib/yoga-api.ts` | Admin screens |

Deleted outright (Tasks 5, 7, 8, 10): `apps/api/src/lib/yoga-challenge.ts`, `apps/api/src/routes/yoga-challenge.ts`, `apps/storefront/src/app/yoga/challenge/`, `apps/storefront/src/app/yoga/courses/[slug]/day/`, `apps/storefront/src/content/yoga-challenge.ts`, storefront components `challenge-calendar`, `challenge-panel`, `choice-group`, `course-progress`, `daily-session`, `lesson-player`, `level-picker`, `level-quiz`, `tracker-form`, `use-challenge-view`, `video-frame`, `video-placeholder`, admin `YogaChallenge.tsx`.

---

### Task 1: Schema additions (no migration yet)

**Files:**
- Modify: `packages/db/src/schema-yoga.ts`

Additive only, so every later task compiles. The migration is generated once, in Task 10.

**Produces (Drizzle fields → columns):**
- `yogaCourses.price: integer('price')` nullable, paise.
- `yogaCourses.aurevaCourseId: text('aureva_course_id')` nullable.
- `yogaEnrolments`: `patientName text('patient_name')`, `patientEmail text('patient_email')`, `patientPhone text('patient_phone')` (all nullable); `aurevaStatus text('aureva_status').notNull().default('none')` with allowed values `'none' | 'pending' | 'enrolled' | 'already_enrolled' | 'failed'`; `aurevaCourseStatus text('aureva_course_status')`; `aurevaNewUser boolean('aureva_new_user')`; `aurevaAttempts integer('aureva_attempts').notNull().default(0)`; `aurevaLastAttemptAt`, `aurevaNextAttemptAt`, `aurevaEnrolledAt` (timestamptz, nullable); `aurevaError text('aureva_error')`.
- Index `yoga_enrolments_aureva_due_idx` on `(aurevaStatus, aurevaNextAttemptAt)`.
- `yogaPayments.priceOptionId` and `yogaPayments.accessDays` become nullable (drop `.notNull()`); they are removed in Task 10.

- [ ] **Step 1:** Add the fields and index above, with a one-line comment on each status column listing its values.
- [ ] **Step 2:** Run `npx pnpm@9.15.9 typecheck`. Expected: passes (nothing reads the new fields yet; `priceOptionId`/`accessDays` inserts still type-check because the values are still supplied).

---

### Task 2: Aureva client

**Files:**
- Create: `apps/api/src/lib/aureva.ts`, `apps/api/src/aureva.test.ts`
- Modify: `packages/config/src/env.ts` (add `AUREVA_ENROLMENT_URL`, `AUREVA_API_KEY`, both `z.string().optional()`, with the yoga marker comment), `render.yaml` (both keys under the API service, `sync: false`, with a comment), `apps/api/src/lib/log-redact.ts` only if it holds a list of secret key names (add `api_key`).

**Produces:**
```ts
export const aurevaConfigured: boolean; // both env values present
export type AurevaResult =
  | { kind: 'enrolled'; courseStatus: 'live' | 'coming_soon'; newUser: boolean }
  | { kind: 'already_enrolled' }
  | { kind: 'rejected'; httpStatus: number; reason: string }   // will not succeed on retry
  | { kind: 'retry'; httpStatus: number | null; reason: string }; // may succeed later
export function classifyAurevaResponse(httpStatus: number, body: unknown): AurevaResult;
export interface AurevaEnrolInput { name: string; email: string; phone: string | null; courseId: string }
export async function enrolAtAureva(
  input: AurevaEnrolInput,
  deps?: { fetch?: typeof fetch; url?: string; apiKey?: string; timeoutMs?: number },
): Promise<AurevaResult>;
```
`reason` is a short fixed word (`unknown_course`, `unauthorized`, `http_<status>`, `timeout`, `network`, `bad_body`); it never contains the key, the request body or Aureva's raw text.

- [ ] **Step 1: Write the failing tests** in `aureva.test.ts` (`node:test`, `node:assert/strict`):

```ts
test('enrolled, live', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: true, course_status: 'live' }),
  { kind: 'enrolled', courseStatus: 'live', newUser: true }));
test('enrolled, coming soon, existing user', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Patient enrolled successfully', new_user: false, course_status: 'coming_soon' }),
  { kind: 'enrolled', courseStatus: 'coming_soon', newUser: false }));
test('already enrolled', () => assert.deepEqual(
  classifyAurevaResponse(200, { success: true, message: 'Already enrolled', new_user: false }), { kind: 'already_enrolled' }));
test('400 unknown course is rejected', () => assert.deepEqual(
  classifyAurevaResponse(400, { error: 'Unknown course ID', valid_course_ids: ['a'] }), { kind: 'rejected', httpStatus: 400, reason: 'unknown_course' }));
test('401 is rejected', () => assert.deepEqual(
  classifyAurevaResponse(401, { error: 'Unauthorized' }), { kind: 'rejected', httpStatus: 401, reason: 'unauthorized' }));
test('other 4xx is rejected', () => assert.equal(classifyAurevaResponse(422, {}).kind, 'rejected'));
for (const s of [408, 429, 500, 502, 503]) test(`${s} is retried`, () => assert.equal(classifyAurevaResponse(s, null).kind, 'retry'));
for (const body of [null, '<html>', {}, { success: false }, { success: true, message: 'Patient enrolled successfully' }])
  test(`200 with unexpected body ${JSON.stringify(body)} is retried as bad_body`, () =>
    assert.deepEqual(classifyAurevaResponse(200, body), { kind: 'retry', httpStatus: 200, reason: 'bad_body' }));
test('request: JSON POST, key in body, no Authorization header, phone omitted when null', async () => {
  let seen: { url: string; init: RequestInit } | undefined;
  const fake = (async (url: string, init: RequestInit) => { seen = { url, init };
    return new Response(JSON.stringify({ success: true, message: 'Already enrolled', new_user: false }), { status: 200 }); }) as typeof fetch;
  await enrolAtAureva({ name: 'A B', email: 'a@b.com', phone: null, courseId: 'meru_dhanda' }, { fetch: fake, url: 'https://x.test/e', apiKey: 'test-key' });
  assert.equal(seen!.url, 'https://x.test/e'); assert.equal(seen!.init.method, 'POST');
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { api_key: 'test-key', patient_name: 'A B', patient_email: 'a@b.com', course_id: 'meru_dhanda' });
  assert.equal(new Headers(seen!.init.headers).has('authorization'), false);
});
test('a thrown fetch is retry/network, an abort is retry/timeout, and neither result mentions the key', async () => { /* fake fetch that throws; fake that never resolves with timeoutMs: 10 */ });
test('missing url or key: rejected with reason not_configured, no fetch call', async () => { /* httpStatus 0 */ });
```

- [ ] **Step 2:** Run `cd apps/api && npx tsx --test src/aureva.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `aureva.ts`. Default `timeoutMs` 10 000 with `AbortController`; read env through the same accessor `lib/razorpay.ts` uses; non-JSON response text is parsed with a `try` and passed to `classifyAurevaResponse` as `null`.
- [ ] **Step 4:** Run the test file. Expected: PASS.

---

### Task 3: Pure rules

**Files:**
- Create: `apps/api/src/lib/yoga-aureva.ts` (pure part only in this task), `apps/api/src/yoga-aureva.test.ts`
- Modify: `apps/api/src/lib/yoga.ts`, `apps/api/src/lib/yoga-course.ts`, `apps/api/src/yoga.test.ts`

**Produces:**
```ts
// lib/yoga.ts — everything about lessons, access windows and the challenge is deleted in Task 5; add now:
export const enrolInput: z.ZodType<{ courseSlug: string; name: string; email: string; phone: string }>; // strict
//   courseSlug 1..120; name trimmed, 2..120; email trimmed, lower-cased, z.email, max 254; phone trimmed, 7..20 chars, digits/space/+/- only
// verifyInput: unchanged

// lib/yoga-course.ts
export type CourseRow = { slug; title; subtitle; description; keywords; lengthDays; status: string; price: number | null; aurevaCourseId: string | null };
export type CourseSummary = Omit<CourseRow, 'aurevaCourseId'> & { enrollable: boolean };
export function toCourseSummary(row: CourseRow): CourseSummary; // enrollable = status 'live' && aurevaCourseId && price > 0; never exposes aurevaCourseId

// lib/yoga-aureva.ts
export const RETRY_GAPS_MIN = [1, 5, 15, 60, 180, 360, 720] as const; // after attempts 1..7; attempt 8 is the last (about 22 hours in all)
export function nextAttemptAt(attemptsMade: number, now: Date): Date | null; // null once attemptsMade >= 8
export function aurevaPhone(raw: string): string | null; // via normalizePhone (lib/phone.ts): '91'+10 digits -> the 10 digits; other valid -> digits with country code; invalid -> null
export type AurevaPatch = { aurevaStatus: 'pending' | 'enrolled' | 'already_enrolled' | 'failed'; aurevaCourseStatus?: string | null;
  aurevaNewUser?: boolean | null; aurevaError: string | null; aurevaNextAttemptAt: Date | null; aurevaEnrolledAt?: Date };
export function applyOutcome(attemptsMade: number, result: AurevaResult, now: Date, opts?: { manual?: boolean }): AurevaPatch;
```
`applyOutcome` rules (`attemptsMade` counts this attempt): `enrolled` → status `enrolled`, course status and `newUser` stored, error null, `aurevaEnrolledAt` now. `already_enrolled` → `already_enrolled` when `attemptsMade === 1 && !manual`, else `enrolled`. `rejected` → `failed`, error `reason`, no next attempt. `retry` → `pending` with `nextAttemptAt(attemptsMade, now)`; when that is null → `failed`. A manual resend that gets `retry` → `failed` (staff see the result at once; no automatic schedule restarts).

- [ ] **Step 1: Write the failing tests** in `yoga-aureva.test.ts` and `yoga.test.ts`:

```ts
test('nextAttemptAt: gaps 1,5,15,60,180,360,720 minutes then null', () => {
  const now = new Date('2026-12-16T00:00:00Z');
  [1,5,15,60,180,360,720].forEach((m, i) => assert.equal(nextAttemptAt(i + 1, now)!.getTime(), now.getTime() + m * 60_000));
  assert.equal(nextAttemptAt(8, now), null);
});
test('aurevaPhone', () => {
  for (const raw of ['9876543210', '+91 98765 43210', '09876543210', '919876543210']) assert.equal(aurevaPhone(raw), '9876543210');
  assert.equal(aurevaPhone('+61 412 345 678'), '61412345678');
  assert.equal(aurevaPhone('abc'), null);
});
test('applyOutcome: first-attempt already_enrolled is flagged; later or manual is enrolled', () => {
  assert.equal(applyOutcome(1, { kind: 'already_enrolled' }, now).aurevaStatus, 'already_enrolled');
  assert.equal(applyOutcome(2, { kind: 'already_enrolled' }, now).aurevaStatus, 'enrolled');
  assert.equal(applyOutcome(1, { kind: 'already_enrolled' }, now, { manual: true }).aurevaStatus, 'enrolled');
});
test('applyOutcome: rejected fails with no next attempt; retry stays pending until attempt 8; manual retry fails', () => { /* as in the rules above */ });
test('applyOutcome: enrolled stores course status and new_user and clears the error', () => { /* … */ });
test('enrolInput: trims and lower-cases the email; refuses a bad email, a 1-letter name, extra keys, an amount', () => {
  assert.equal(enrolInput.parse({ courseSlug: 'meru-dhanda', name: ' A B ', email: ' A@B.Com ', phone: '+91 98765 43210' }).email, 'a@b.com');
  for (const bad of [{ email: 'a@' }, { name: 'A' }, { amount: 100 }, { phone: 'call me' }])
    assert.equal(enrolInput.safeParse({ courseSlug: 's', name: 'A B', email: 'a@b.com', phone: '9876543210', ...bad }).success, false);
});
test('toCourseSummary: enrollable needs live + aureva id + price > 0, and hides the aureva id', () => {
  const base = { slug: 's', title: 't', subtitle: null, description: null, keywords: null, lengthDays: 30, status: 'live', price: 199900, aurevaCourseId: 'x' };
  assert.equal(toCourseSummary(base).enrollable, true);
  for (const o of [{ status: 'coming_soon' }, { price: null }, { price: 0 }, { aurevaCourseId: null }]) assert.equal(toCourseSummary({ ...base, ...o }).enrollable, false);
  assert.equal('aurevaCourseId' in toCourseSummary(base), false);
});
```
Delete the tests in `yoga.test.ts` for `toCourseSummary`'s old signature only; leave lesson and challenge tests until Task 5.

- [ ] **Step 2:** Run both test files. Expected: FAIL (missing exports).
- [ ] **Step 3:** Implement. Keep the old `enrolInput` call sites compiling by updating `routes/yoga-enrol.ts` and `routes/yoga.ts` minimally is **not** done here: instead name the new schema `enrolInput` only after Task 5 replaces the route. Until then export it as `enrolInputV2` and the new summary as `toCourseSummaryV2`; Task 5 renames both and deletes the old ones.
- [ ] **Step 4:** Run both test files (tests import the `V2` names until Task 5). Expected: PASS. Run `npx pnpm@9.15.9 typecheck`. Expected: passes.

---

### Task 4: Confirm a payment and send the enrolment to Aureva

**Files:**
- Modify: `apps/api/src/lib/yoga-payments.ts`, `apps/api/src/lib/yoga-aureva.ts`, `apps/api/src/lib/emails/yoga-enrolment.ts`, `apps/api/src/yoga-payments.test.ts`, `apps/api/src/yoga-aureva.test.ts`

**Consumes:** `enrolAtAureva`, `AurevaResult` (Task 2); `applyOutcome`, `aurevaPhone` (Task 3).

**Produces:**
```ts
// lib/yoga-aureva.ts
export const CLAIM_GAP_MS = 30_000;
export function canClaim(row: { status: string; aurevaStatus: string; aurevaLastAttemptAt: Date | null }, now: Date, manual: boolean): boolean;
//   needs status 'active'; automatic: aurevaStatus 'pending'; manual: 'pending' | 'failed' | 'already_enrolled'; and no attempt in the last CLAIM_GAP_MS
export async function sendEnrolmentToAureva(
  enrolmentId: string,
  opts?: { manual?: boolean; log?: { info(m: string): void; error(e: unknown): void }; enrol?: typeof enrolAtAureva },
): Promise<'sent' | 'skipped'>;
```
`sendEnrolmentToAureva`: (1) one `UPDATE yoga_enrolments SET aureva_attempts = aureva_attempts + 1, aureva_last_attempt_at = now() WHERE id = $1 AND <canClaim as SQL> RETURNING …` — zero rows means `'skipped'`; this row claim is what makes verify, webhook and the job safe together. (2) load the course's `aurevaCourseId`; missing → patch as `rejected / no_course_id`. (3) call `enrol` with `patientName`, `patientEmail`, `aurevaPhone(patientPhone)`. (4) write `applyOutcome(...)`. (5) if the result is `enrolled` and its `courseStatus` differs from the course's status (and the course is not `hidden`), update the course status and purge the `yoga` storefront tag the way admin course writes do. Log only `{ enrolmentId, kind, reason }`.

`confirmYogaPayment` changes: no access window (`startsAt = now` on first activation, `endsAt` stays null); in the same transaction set `aurevaStatus: 'pending', aurevaNextAttemptAt: now`; after commit send the receipt email, then `void sendEnrolmentToAureva(id, { log }).catch(log.error)` (not awaited, so verify answers at once). Return type unchanged. Remove `accessWindow` import/export and `reusableOrder`'s `priceOptionId`/`accessDays` arguments:
```ts
export function reusableOrder(row: { status: string; amount: number; createdAt: Date }, price: number, now: Date): boolean;
```
Receipt email (`renderYogaEnrolment({ courseTitle, amount })`): subject stays `Your <brand> yoga course is ready`; body says the payment of ₹X for the course is received, "Your course is delivered by Aureva Yoga. Look for an email from Aureva Yoga with your login link.", and "If it has not arrived within an hour, contact us" with the brand's support contact from `lib/brand.ts`. No dates, no course link to `/day`. `sendYogaEnrolmentEmail(enrolmentId, log)` sends to `yoga_enrolments.patient_email`.

- [ ] **Step 1: Write the failing tests:**
```ts
test('canClaim: automatic needs active + pending + no attempt in the last 30 s', () => { /* true; false for status pending, aurevaStatus enrolled/failed, last attempt 10 s ago */ });
test('canClaim: manual also allows failed and already_enrolled', () => { /* … */ });
test('two sends for one enrolment make one Aureva call', async () => {
  // Use the claim through an injected executor: export `claimAndSend(claim: () => Promise<Row | null>, …)` so the test passes a claim that returns the row once and null after.
  // Assert the injected `enrol` was called exactly once and the second call returned 'skipped'.
});
test('receipt email: names Aureva Yoga, shows the amount, has no date and no "until"', () => {
  const m = renderYogaEnrolment({ courseTitle: 'Meru Dhanda', amount: 199900 });
  assert.match(m.text, /Aureva Yoga/); assert.match(m.text, /1,999/); assert.doesNotMatch(m.text, /until|\b20\d\d\b/);
});
test('reusableOrder: reused when created, same amount, under 15 minutes; not otherwise', () => { /* … */ });
```
Delete the `accessWindow` tests and reverse the old "no Aureva wording" email test.
- [ ] **Step 2:** Run `npx tsx --test src/yoga-payments.test.ts src/yoga-aureva.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement as described; split `sendEnrolmentToAureva` into the SQL claim and a `claimAndSend` core that takes the claim, load and write steps as functions, so the core is tested without a database.
- [ ] **Step 4:** Run the two test files. Expected: PASS. `npx pnpm@9.15.9 typecheck` passes (update the `reusableOrder` call in `routes/yoga-enrol.ts` to the new signature with `option.amount` for now).

---

### Task 5: Customer API: catalogue, enrol, verify; remove lessons and the challenge

**Files:**
- Create: `apps/api/src/lib/yoga-razorpay.ts`
- Modify: `apps/api/src/routes/yoga.ts`, `apps/api/src/routes/yoga-enrol.ts`, `apps/api/src/lib/yoga.ts`, `apps/api/src/lib/yoga-course.ts`, `apps/api/src/yoga.test.ts`, `apps/api/src/yoga-payments.test.ts`
- Delete: `apps/api/src/routes/yoga-challenge.ts`, `apps/api/src/lib/yoga-challenge.ts`

**Produces (HTTP):**
- `GET /v1/yoga/catalog`, `GET /v1/yoga/courses/:slug`, `GET /v1/yoga/slugs`: courses as `CourseSummary` (`price`, `enrollable`; no `priceFrom`, `lessons`, `priceOptions`).
- `GET /v1/yoga/me/enrolments` → `[{ courseSlug, title, status: 'active' | 'cancelled', paidAt: string | null }]` (pending rows hidden, as `learnerVisibleEnrolment` does today).
- `POST /v1/yoga/enrol` body `enrolInput` → `201 { paymentId, razorpayOrderId, amount, currency, keyId, courseTitle }`. Errors: `404 not_found` (flag off, unknown or hidden course), `400 invalid`, `503 prepaid_unavailable`, `503 yoga_delivery_unavailable` (`!aurevaConfigured`), `409 not_enrollable`, `409 already_enrolled`.
- `POST /v1/yoga/enrol/verify`: unchanged body; answers `{ status }` (no `endsAt`).
- Removed: `/v1/yoga/me/courses/*`, `/v1/yoga/challenge/*`, `/v1/yoga/me/challenge*`.

```ts
// lib/yoga-razorpay.ts
export async function fetchOrderPayments(orderId: string): Promise<{ id: string; status: string; amount: number; currency: string }[]>;
//   GET https://api.razorpay.com/v1/orders/<id>/payments with the same basic auth env as lib/razorpay.ts; throws on a non-2xx
// lib/yoga-payments.ts
export type PriorOrderDecision = 'reuse' | 'confirm_prior' | 'new_order';
export function decidePriorOrder(prior: { status: string; amount: number; createdAt: Date } | null, price: number, now: Date,
  gatewayPayments: { status: string }[] | null): PriorOrderDecision;
```
`decidePriorOrder`: no prior or prior not `created`/`failed` → `new_order`; `reusableOrder` true → `reuse`; otherwise, when any gateway payment is `captured` → `confirm_prior`; else `new_order`. `gatewayPayments` is fetched only when the prior row exists and is not reusable.

Enrol route order of checks: flag → body → Razorpay configured → Aureva configured → course by slug (hidden → 404) → `toCourseSummary(row).enrollable` else 409 → existing enrolment with status `active` → 409 `already_enrolled` → upsert the `pending` enrolment and write `patientName/Email/Phone` (a `cancelled` enrolment is set back to `pending`) → latest payment row for the enrolment → `decidePriorOrder`. On `confirm_prior` call `confirmYogaPayment(prior.providerOrderId, { providerPaymentId, amount, currency, log })` and answer `409 already_enrolled`. If `fetchOrderPayments` throws, answer `502 payment_gateway_error` (do not create a second order blind). New orders use `row.price`.

- [ ] **Step 1: Write the failing tests** (`yoga-payments.test.ts`):
```ts
test('decidePriorOrder', () => {
  const now = new Date('2026-12-16T10:00:00Z'); const ago = (min: number) => new Date(now.getTime() - min * 60_000);
  assert.equal(decidePriorOrder(null, 199900, now, null), 'new_order');
  assert.equal(decidePriorOrder({ status: 'created', amount: 199900, createdAt: ago(5) }, 199900, now, null), 'reuse');
  assert.equal(decidePriorOrder({ status: 'created', amount: 199900, createdAt: ago(20) }, 199900, now, [{ status: 'captured' }]), 'confirm_prior');
  assert.equal(decidePriorOrder({ status: 'created', amount: 199900, createdAt: ago(20) }, 199900, now, [{ status: 'failed' }]), 'new_order');
  assert.equal(decidePriorOrder({ status: 'created', amount: 149900, createdAt: ago(5) }, 199900, now, []), 'new_order'); // price changed: not reused
  assert.equal(decidePriorOrder({ status: 'created', amount: 149900, createdAt: ago(5) }, 199900, now, [{ status: 'captured' }]), 'confirm_prior');
  assert.equal(decidePriorOrder({ status: 'captured', amount: 199900, createdAt: ago(5) }, 199900, now, null), 'new_order');
});
```
- [ ] **Step 2:** Run the file. Expected: FAIL.
- [ ] **Step 3:** Implement `decidePriorOrder`, `fetchOrderPayments` and the routes. Rename `enrolInputV2` → `enrolInput` and `toCourseSummaryV2` → `toCourseSummary`, deleting the old ones. In `lib/yoga.ts` delete everything except `enrolInput`, `verifyInput` and `learnerVisibleEnrolment`; delete the matching tests. In `routes/yoga.ts` delete `lessonPayload`, `lessonAccess`, `canComplete`, `videosEnabled`, `learnerCourse` and the lesson routes, and drop the challenge route registrations.
- [ ] **Step 4:** Run `cd apps/api && npx tsx --test src/yoga.test.ts src/yoga-payments.test.ts src/yoga-aureva.test.ts src/aureva.test.ts`. Expected: PASS. `npx pnpm@9.15.9 typecheck` for `apps/api` passes except `routes/admin-yoga.ts` uses fixed in Task 7; if it fails only there, proceed.

---

### Task 6: Retry job

**Files:**
- Create: `apps/api/src/jobs/yoga-aureva.ts`
- Modify: `apps/api/src/jobs/index.ts` (one marked line: `startYogaAurevaRetry(log);`)

**Consumes:** `sendEnrolmentToAureva`, `isMissingTable` (`lib/yoga-payments.ts`), `aurevaConfigured`.

**Produces:** `export function startYogaAurevaRetry(log: JobLogger): void;` and `export const dueWhere: SQL` (status `active`, `aureva_status = 'pending'`, `aureva_next_attempt_at <= now()`).

Every 60 s (first run after 20 s): no-op without a database or when `!aurevaConfigured`; select up to 20 due enrolment ids ordered by `aureva_next_attempt_at`; call `sendEnrolmentToAureva` for each in turn. It does not use `startLockedInterval` (network calls must not sit inside a transaction); the row claim in Task 4 makes two instances safe. A missing yoga table (`isMissingTable`) is swallowed. A run still in progress is not overlapped (in-process flag, as `locked-interval.ts` does).

- [ ] **Step 1:** Implement the job and register it.
- [ ] **Step 2:** `npx pnpm@9.15.9 typecheck` and `cd apps/api && npx tsx --test src/yoga-aureva.test.ts`. Expected: PASS. (The schedule and claim are already tested; the job body is a loop over them.)

---

### Task 7: Admin API

**Files:**
- Modify: `apps/api/src/lib/yoga-admin.ts`, `apps/api/src/routes/admin-yoga.ts`, `apps/api/src/lib/permissions.ts`, `apps/api/src/permissions.test.ts`, `apps/api/src/yoga.test.ts`

**Produces (HTTP, all under the `yoga_courses` flag as today):**
- `GET/POST/PATCH /v1/admin/yoga/courses[...]`: course rows carry `price: number | null`, `aurevaCourseId: string | null`, `paidCount: number`; inputs accept `price` (integer paise, 0 < price ≤ 10 000 000, or null) and `aurevaCourseId` (`/^[a-z0-9_]{1,64}$/` or null). No lesson or price-option fields. A course cannot be set `live` without both → `409 not_sellable`.
- `GET /v1/admin/yoga/payments?q=&courseId=&status=&aureva=` (`yoga.read`) → rows `{ paymentId, enrolmentId, paidAt, createdAt, amount, currency, paymentStatus, providerPaymentId, providerOrderId, courseTitle, courseSlug, patientName, patientEmail, patientPhone, enrolmentStatus, aurevaStatus, aurevaCourseStatus, aurevaError, aurevaAttempts, aurevaLastAttemptAt }`, newest first, limit 200; `q` matches name, email or phone (case-insensitive, max 100 chars); `status` ∈ `created|captured|failed`; `aureva` ∈ the five Aureva statuses.
- `POST /v1/admin/yoga/enrolments/:id/aureva/resend` (`yoga.manage`) body `{ name?, email?, phone? }` (same field rules as `enrolInput`) → updates any given fields, calls `sendEnrolmentToAureva(id, { manual: true })` **awaited**, answers the fresh row; `409 not_active` when the enrolment is not `active`; `409 busy` when the send was `'skipped'`. Audit entry `yoga.enrolment.aureva_resend` listing which fields changed (field names only, no values).
- `POST /v1/admin/yoga/enrolments/:id/cancel` (`yoga.manage`) body `{ reason: string 1..500 }` → status `cancelled`, `endedReason`; `409` when not `active`. Audit entry `yoga.enrolment.cancel`.
- Removed: `/courses/:id/lessons`, `/courses/:id/prices`, `/enrolments` (replaced by `/payments`), `/enrolments/:id/access`, `/challenge/*`. Remove permission `yoga.health`.

```ts
// lib/yoga-admin.ts
export const courseCreateInput, coursePatchInput;                 // with price, aurevaCourseId
export const paymentListQuery;                                    // q, courseId, status, aureva
export const resendInput; export const cancelInput;
export function canGoLive(c: { price: number | null; aurevaCourseId: string | null }): boolean;
```
- [ ] **Step 1: Write the failing tests** (`yoga.test.ts`): `coursePatchInput` accepts `{ price: 199900, aurevaCourseId: 'meru_dhanda' }`, refuses `price: 0`, `price: 1.5`, `aurevaCourseId: 'Meru-Dhanda'`; `canGoLive` false without either; `paymentListQuery` refuses an unknown `aureva` value and a 101-character `q`; `resendInput` lower-cases the email and refuses extra keys. In `permissions.test.ts` assert `yoga.health` is gone and `yoga.read`/`yoga.manage` remain.
- [ ] **Step 2:** Run the two files. Expected: FAIL.
- [ ] **Step 3:** Implement; delete `lessonsPutInput`, `pricesPutInput`, `accessInput`, `canEndAccess`, `grantBase`, `groupActivePrices`, `runListQuery`, `LESSON_STATUSES`, `ACCESS_DAYS_MAX` and their tests.
- [ ] **Step 4:** `npx pnpm@9.15.9 --filter ./apps/api test` (or `cd apps/api && npx tsx --test src/*.test.ts`) and `npx pnpm@9.15.9 typecheck`. Expected: PASS for `apps/api`.

---

### Task 8: Storefront kit and enrol flow

**Files:**
- Modify: `packages/storefront-kit/src/yoga.ts`, `apps/storefront/src/lib/yoga.ts`, `lib/yoga-learn.ts`, `lib/yoga-format.ts`, `components/yoga/enrol-button.tsx`, `components/yoga/price-tag.tsx`, `components/yoga/course-card.tsx`, `content/yoga.ts`, `content/site.ts`, `app/sitemap.ts`, `next.config.ts` (remove `https://player.vimeo.com` from `frame-src`), `app/yoga/courses/[slug]/page.tsx`
- Delete: the storefront files listed under "Deleted outright", and `YOGA_CHALLENGE_LIVE`, `challengeTeaser` from `content/yoga.ts`

**Produces:**
```ts
// storefront-kit yoga.ts
export interface YogaCourseSummary { slug; title; subtitle; description; keywords; lengthDays: number | null; status: YogaCourseStatus; price: number | null; enrollable: boolean }
export type YogaCourse = YogaCourseSummary;
export interface YogaEnrolmentSummary { courseSlug: string; title: string; status: 'active' | 'cancelled'; paidAt: string | null }
export interface YogaEnrolInput { courseSlug: string; name: string; email: string; phone: string }
// createYogaApi: catalog(), course(slug), slugs(), myEnrolments(), enrol(input: YogaEnrolInput), verify(input) -> { status }
// lib/yoga-format.ts
export function formatYogaPrice(amountPaise: number): string; // "₹1,999"
// content/site.ts
site.yogaProvider = { name: 'Aureva Yoga', url: site.yoga } // the existing external Aureva link
```
Enrol flow in `enrol-button.tsx` (keep its phase machine and polling): pressing Enrol when signed in opens a shadcn `Dialog` with a form (existing `ui/input.tsx`): Full name, Email, Phone, prefilled from the signed-in profile; each field has a visible label, `autocomplete` (`name`, `email`, `tel`), `inputmode`, inline error text tied with `aria-describedby`; under the fields the exact line "Your name, email and phone number are shared with Aureva Yoga, who deliver this course."; submit button "Pay ₹X". On submit call `enrol(input)`, then Razorpay with the returned order, then `verify`. Confirmed state copy: "You're all set. Check your email for a login link from Aureva Yoga. If it has not arrived within an hour, contact us." with the site's contact link. Enrolled state on the course page (from `myEnrolments`): "You're enrolled. Your course is on Aureva Yoga." with a link to `site.yogaProvider.url` (new tab, `rel="noopener"`). `enrolErrorText` gains `already_enrolled` ("You have already bought this course.") and `yoga_delivery_unavailable` ("Enrolment is not available right now. Please try again later."). Analytics: if the storefront fires an event on enrol or purchase, it carries no course slug or title and no patient detail.

- [ ] **Step 1:** Add a test `apps/storefront/src/lib/yoga-format.test.ts` beside `yoga-seo.test.ts`, in the same runner: `formatYogaPrice(199900) === '₹1,999'`, `formatYogaPrice(249900) === '₹2,499'`, `formatYogaPrice(179910) === '₹1,799.10'`. Run it; expected FAIL.
- [ ] **Step 2:** Update the kit types and calls; delete the lesson and challenge types and calls.
- [ ] **Step 3:** Delete the listed files; fix every import the deletion breaks (`app/sitemap.ts`, `app/yoga/page.tsx` challenge links, `lib/yoga-learn.ts` lesson helpers and `vimeoEmbedUrl`).
- [ ] **Step 4:** Rework `enrol-button.tsx`, `price-tag.tsx`, `course-card.tsx` and the course page's enrolled state as above.
- [ ] **Step 5:** `npx pnpm@9.15.9 check`. Expected: storefront typecheck, lint, tests and boundaries pass.

---

### Task 9: Redesign `/yoga`, `/yoga/courses`, `/yoga/courses/<slug>`

**Files:**
- Modify: `apps/storefront/src/app/yoga/page.tsx`, `app/yoga/courses/page.tsx`, `app/yoga/courses/[slug]/page.tsx`, `components/yoga/course-card.tsx`, `components/yoga/course-search.tsx`, `content/yoga.ts`, `docs/design-system.md` (add a "Yoga pages" row under "Components to reuse")
- Create: `apps/storefront/src/components/yoga/yoga-hero.tsx`, `components/yoga/yoga-icons.ts`

**Consumes:** `YogaCatalog`, `YogaCourse` (Task 8); the shared pieces `pickIcons`, `TreatmentIcon` (`components/treatments/treatment-parts.tsx`), `Container`, `CtaLink`, `Breadcrumbs`, `Accordion`.

**Produces:** `YogaHero({ eyebrow, title, intro, image, facts?: { label: string; value: string }[], children? })` — the treatment page's banner: photo (`next/image`, `fill`, `priority`, fixed aspect box) with the dark panel over its lower edge, then an optional facts strip. `categoryIcon(slug: string): LucideIcon` in `yoga-icons.ts`, a fixed map for the 9 category slugs in `tooling/yoga-import/data/catalog.json` with a default.

- [ ] **Step 1:** Run the `ui-ux-pro-max` skill (`python3 ~/.claude/skills/ui-ux-pro-max/scripts/search.py "yoga therapy course wellness clinic" --design-system -p "Keva Ayurveda"`) and read `docs/design-system.md`, `components/treatments/treatment-page.tsx` and `components/diseases/disease-index.tsx`. Use the site's existing tokens, not the skill's colour or font suggestions.
- [ ] **Step 2:** Build `/yoga` in this section order (from the spec's sketch): `YogaHero` (image `/images/store/yoga-sunrise.webp`, CTA "Browse courses") → facts row (number of courses, number of concerns, "Guided day by day", counted from the catalogue) → "Find a course for your concern": one icon card per category linking to `/yoga/courses#category-<slug>` → sage band "Your therapist" (text-only until a portrait exists; leave an optional `therapist.photo` in `content/yoga.ts`) → "How it works", four numbered steps with line icons: Choose a course / Pay on Keva / Get your login link by email from Aureva Yoga / Practise day by day on Aureva Yoga → sage band "Before you start" → Questions accordion (FAQ JSON-LD unchanged in mechanism) → closing consultation band (`TreatmentCta` or `blog/consult-cta.tsx`, whichever the speciality pages use). Rewrite `howItWorks` and any FAQ answer in `content/yoga.ts` that says lessons are watched on Keva or mentions the challenge or monthly access.
- [ ] **Step 3:** `/yoga/courses`: `YogaHero` (no facts) with breadcrumbs, then the existing search and category groups; `course-card` shows the category icon, length, `formatYogaPrice(price)` or "Coming soon".
- [ ] **Step 4:** `/yoga/courses/<slug>`: `YogaHero` with facts (Length "N days" when known, Price, "Delivered by Aureva Yoga"), description, a "How access works" block (three lines: pay once on Keva, login link by email from Aureva Yoga, practise on Aureva Yoga), the Enrol panel from Task 8, breadcrumbs.
- [ ] **Step 5:** Verify in a browser with the `run` skill and both flags on locally: 360 px, 768 px and 1280 px widths; keyboard through the hero CTA, category cards, accordion and Enrol dialog; reduced motion; no layout shift from the banner image. If no local database is available, say so in the hand-over instead of claiming it was checked.
- [ ] **Step 6:** `npx pnpm@9.15.9 check`. Expected: PASS.

---

### Task 10: Admin UI, migration, importer, docs

**Files:**
- Modify: `apps/admin/src/lib/yoga-api.ts`, `pages/yoga/YogaTabs.tsx`, `routes.tsx`, `YogaCourses.tsx`, `YogaCourseForm.tsx`, `YogaDialogs.tsx`; rename `YogaEnrolments.tsx` → `YogaPayments.tsx`; delete `YogaChallenge.tsx`
- Modify: `packages/db/src/schema-yoga.ts`, `packages/db/sql/05_yoga.sql`; create `packages/db/migrations/0013_yoga_aureva.sql` (+ journal and snapshot from `db:generate`)
- Modify: `tooling/yoga-import/src/seed-plan.ts`, `seed.ts`, `seed-plan.test.ts`, `data/catalog.json`, `README.md`; delete `data/challenge.json`
- Modify: `YOGA.md`, `docs/feature-flags.md`, `docs/plans/2026-12-08-yoga-courses.md` (status line: superseded by the 16 Dec design)

**Admin:** two tabs, `Courses` (`/yoga`) and `Payments` (`/yoga/payments`). Course form fields: title, subtitle, description, keywords, category, length (days), status, **Price (₹)**, **Aureva course ID**; no lessons or price-options sections; "Live" disabled with a hint until price and ID are set. Payments table columns: Paid on, Patient (name, email, phone), Course, Amount, Payment (status + Razorpay payment ID, copyable), Aureva (status badge; `failed` shows the reason, `already_enrolled` is highlighted "Already had this course at Aureva: check for refund"; `enrolled` shows live or coming soon). Filters: search, course, payment status, Aureva status. Row actions (managers): "Send to Aureva again" (dialog with editable name, email, phone) and "Mark cancelled" (dialog with reason). Hooks: `useYogaPayments(filters)`, `useResendToAureva()`, `useCancelYogaEnrolment()`.

**Schema, final shape:** remove `yogaLessons`, `yogaLessonProgress`, `yogaChallengeRuns`, `yogaChallengeCheckins`, `yogaPriceOptions`, and `yogaPayments.priceOptionId` / `accessDays`. Then `npx pnpm@9.15.9 db:generate` (name `yoga_aureva`) and hand-edit `0013_yoga_aureva.sql` so it runs in this order:
1. the generated `ADD COLUMN` / `CREATE INDEX` statements;
2. data: `UPDATE yoga_courses c SET price = (SELECT min(o.amount) FROM yoga_price_options o WHERE o.course_id = c.id AND o.is_active);`
3. data: `UPDATE yoga_courses SET aureva_course_id = replace(slug, '-', '_') WHERE slug <> 'yoga-asthma';`
4. data: set `status = 'live'` for the 17 live slugs and `'coming_soon'` for the 37 coming-soon slugs listed in the spec (slug form, hyphens), only `WHERE status <> 'hidden'`; `UPDATE yoga_courses SET status = 'hidden' WHERE slug = 'yoga-asthma';`
5. data: `UPDATE yoga_enrolments SET aureva_status = 'none'` is the default already; no backfill of patient details (no real enrolments exist);
6. the generated `DROP COLUMN` / `DROP TABLE` statements (child tables before parents);
7. `DELETE FROM settings WHERE key = 'yoga';`

`05_yoga.sql`: remove the four dropped tables and `yoga_price_options` from the RLS statements and the header comment; change the guard to test only `public.yoga_courses`.

**Importer:** `catalog.json` gains `aurevaCourseId` and `price` (249900 where `pregnancy` is true, else 199900) per course, statuses per the spec, `lessons` arrays removed, `yoga-asthma` status `hidden` with `aurevaCourseId: null`. `buildSeedPlan` returns `{ categories, courses }` with those fields; price-option and lesson planning and their tests go; `--force` still never changes status or price on an existing row.

**`YOGA.md`** rewritten: what it is (selling on Keva, delivery by Aureva), switches (two flags plus `AUREVA_ENROLMENT_URL` / `AUREVA_API_KEY`), file list, engine hook lines (re-grep `see YOGA.md`; add `jobs/index.ts`, `packages/config/src/env.ts`; drop the Vimeo CSP row and `yoga.health`), operator rules (one payment per course; Aureva statuses and what each means; resend and cancel; refunds manual plus an email to Aureva; `already_enrolled` flag), and the go-live list from the spec's "Before go-live".

- [ ] **Step 1: Failing tests.** `tooling/yoga-import/src/seed-plan.test.ts`: the plan has 55 courses, 17 with status `live`, every non-hidden course has `aurevaCourseId === slug.replaceAll('-', '_')`, `yoga-asthma` is `hidden` with a null ID, pregnancy courses are priced 249900 and the rest 199900, and the plan has no `lessons` or `priceOptions` keys. Add `packages/db/src/yoga-migration.test.ts`: reads `migrations/0013_yoga_aureva.sql` and asserts the price `UPDATE` appears before `DROP TABLE "yoga_price_options"`, and that all 17 live slugs appear in the file. Run both; expected FAIL.
- [ ] **Step 2:** Change the schema, generate and hand-edit the migration, update `05_yoga.sql`. Run the db test. Expected: PASS.
- [ ] **Step 3:** Update the importer and its data. Run `npx pnpm@9.15.9 --filter yoga-import test`. Expected: PASS. Run `npx pnpm@9.15.9 --filter yoga-import seed --dry-run`. Expected: prints 55 courses, no lessons, opens no database.
- [ ] **Step 4:** Build the admin screens. `npx pnpm@9.15.9 typecheck` and `lint`. Expected: PASS.
- [ ] **Step 5:** Rewrite `YOGA.md`; update `docs/feature-flags.md` flag descriptions and `packages/core/src/feature-flags.ts` descriptions for the two yoga flags (text only: "...let signed-in customers buy a course; the course is delivered by the partner named in YOGA.md").
- [ ] **Step 6:** `grep -rn "yogaLessons\|yogaChallenge\|priceOption\|accessDays\|vimeo\|challenge" apps packages tooling --include=*.ts --include=*.tsx -i | grep -iv "node_modules"`. Expected: no yoga-related hits left (a non-yoga "challenge" hit, if any, is explained in the hand-over).
- [ ] **Step 7:** `npx pnpm@9.15.9 check`. Expected: typecheck, lint, test, boundaries all pass.

---

## After the plan (needs the user's go-ahead each time)

- Apply migration 0013 and `05_yoga.sql` to a database; run the seed.
- One real test enrolment against Aureva (it creates a real account and sends a real email).
- A Razorpay test payment end to end, and a forced Aureva failure (wrong key in a local env) showing in Admin → Yoga → Payments and retrying.
- Commit, push `feature/yoga-aureva`, open the PR.
