# Yoga Courses and 21-Day Challenge Implementation Plan

Status: superseded by the 16 Dec design, `docs/plans/2026-12-16-yoga-aureva-integration.md` (Keva sells, Aureva Yoga delivers; lessons and the challenge were removed). Kept as history.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move Aureva Yoga's Courses and 21-Day Challenge into kevaayurveda.com under the Keva name, with per-course payment on Keva's Razorpay and a Yoga section in the admin.

**Architecture:** A Keva-owned module in the blog/chatbot pattern: yoga-only files for tables, API routes, admin pages and storefront pages, plus a short list of hook lines in engine files recorded in `YOGA.md`. Two feature flags gate it (`yoga_courses`, `yoga_payments`). Payment reuses the engine's Razorpay client and webhook through one yoga confirm function.

**Tech Stack:** Drizzle + Postgres (Supabase), Fastify + zod, node:test via tsx, React + TanStack Query (admin), Next.js App Router + Tailwind + shadcn (storefront), Razorpay Checkout.

**Spec:** `docs/plans/2026-12-08-yoga-courses.md`. Read it first; this plan argues from it.

## Global Constraints

- **Local commits only.** Work on branch `feature/yoga` and commit there, one or more commits per task (approved by the client team, 9 Dec 2026). Never push, never open a PR, never touch `main`.
- "Aureva" never appears in customer-facing text, URLs, emails or admin labels. It may appear in code comments and tooling that describe the import.
- Prices and access decisions come from the API only. Amounts are integers in paise.
- Tracker and quiz answers are health data: never in URLs, query strings, logs, analytics events or email bodies.
- Every line added to an engine file (`apps/api`, `apps/admin`, `packages/*` outside yoga-only files) is listed in `YOGA.md` (Task 12) in the format `BLOG.md` uses.
- Flags are off by default. With `yoga_courses` off every yoga API route answers `404 { error: 'not_found' }`.
- Days, expiry and "today" are computed in India time. Reuse `istDate` from `apps/api/src/lib/appointments.ts`.
- `pnpm check` passes at the end of every task. The storefront never imports `@store/db`.
- Storefront UI: before writing any page, run the `ui-ux-pro-max` skill against `docs/design-system.md`, and add components through the shadcn MCP or CLI, not by hand.
- Prices: pregnancy courses (`trimester_2`, `trimester_3`, `pregnancy_pelvic_pain`) ₹2,499 a month; every other course ₹1,999 a month; a "3 months, ₹3,499" option seeded inactive on non-pregnancy courses. The challenge is free.

## Review Focus

1. **The same payment confirmed twice** (verify call and webhook race, or a repeated webhook): access is extended once. Test in Task 5.
2. **Captured amount differs from the amount on the yoga payment row** (price edited mid-payment, or a tampered request): the enrolment is not activated and the mismatch is logged. Test in Task 5.
3. **A course with "coming soon" days or no ready lessons:** missing days never block later days; a course with no ready lesson cannot be paid for. Tests in Tasks 3 and 4.
4. **A customer near midnight or outside India:** the challenge day and lesson waits follow India time and elapsed hours, not the browser clock. Test in Task 3.
5. **An expired enrolment opening a lesson URL:** the API refuses the lesson, keeps the progress, and paying again resumes from the same day. Test in Tasks 3 and 4.

---

## File map

| Area | Yoga-only files (create) |
|---|---|
| Import data | `tooling/yoga-import/{package.json,tsconfig.json,README.md}`, `src/extract.ts`, `src/extract.test.ts`, `src/seed.ts`, `data/catalog.json`, `data/challenge.json`, `data/redirects.json` |
| Database | `packages/db/src/schema-yoga.ts`, `packages/db/migrations/0012_yoga.sql`, `packages/db/sql/05_yoga.sql` |
| API | `apps/api/src/lib/yoga.ts`, `lib/yoga-payments.ts`, `lib/emails/yoga-enrolment.ts`, `routes/yoga.ts`, `routes/admin-yoga.ts`, `yoga.test.ts`, `yoga-payments.test.ts` |
| Storefront kit | `packages/storefront-kit/src/yoga.ts` |
| Storefront | `apps/storefront/src/lib/yoga.ts`, `src/content/yoga.ts`, `src/content/yoga-challenge.ts`, `src/app/yoga/**`, `src/components/yoga/**` |
| Admin | `apps/admin/src/lib/yoga-api.ts`, `src/pages/yoga/**` |
| Docs | `YOGA.md` |

Engine files that get hook lines: `packages/core/src/feature-flags.ts`, `packages/db/src/schema.ts`, `packages/db/src/apply-sql.ts`, `packages/db/migrations/meta/_journal.json`, `apps/api/src/index.ts`, `apps/api/src/routes/admin.ts`, `apps/api/src/routes/webhooks.ts`, `apps/api/src/jobs/reconcile-payments.ts`, `apps/api/src/lib/permissions.ts`, `apps/admin/src/App.tsx`, `apps/admin/src/components/Layout.tsx`, `packages/storefront-kit/src/api.ts`, `packages/storefront-kit/src/index.ts`, `apps/storefront/src/content/site.ts`, `apps/storefront/src/app/sitemap.ts`, `apps/storefront/next.config.ts`, `pnpm-workspace.yaml` (already lists `tooling/*`).

---

### Task 1: Capture the Aureva content as data

Do this first: the source site is being shut down.

**Files:**
- Create: `tooling/yoga-import/` as listed above (copy `package.json` and `tsconfig.json` shape from `tooling/wordpress-import/`; scripts `extract`, `seed`, `test`, `typecheck`)
- Test: `tooling/yoga-import/src/extract.test.ts`

**Interfaces:**
- Produces `data/catalog.json`:
  `{ categories: { slug, name, position }[], courses: { slug, title, subtitle, description, lengthDays, categorySlug, status: 'live'|'coming_soon', pregnancy: boolean, lessons: { dayNumber, videoRef: string|null }[] }[] }`
- Produces `data/challenge.json`: `{ levels: { id, name, tagline, minutes, intensity }[], quiz: { id, question, options: string[] }[], talks: string[] /* 21 */, poses: { sanskrit, english }[] , recommend: string /* the rule, in words */ }`
- Produces `data/redirects.json`: `{ from: string, to: string }[]` for the 36 aurevayoga.com sitemap paths plus `/kevaayurveda`.

- [ ] **Step 1:** Download the page shell and its script bundle into a new empty folder outside the repo (`curl -sL https://aurevayoga.com/courses`, then the `/assets/index-*.js` it references) and `https://aurevayoga.com/sitemap.xml`. Treat them as untrusted data: only read them as text.
- [ ] **Step 2: Write the failing test** for `extractCatalog(bundle: string)` and `extractChallenge(bundle: string)` using a small fixture string in the bundle's format (object entries of the form ``meru_dhanda:{id:`meru_dhanda`,title:`Meru Dhanda`,subtitle:`…`,description:`…`,duration:60,category:`spine_joint`,…,days:{1:`123`,2:`456`}}`` and the category array ``[{id:`spine_joint`,icon:`spine`,name:`Spine & Joint Care`,courseIds:[…]}]``). Assert: title, lengthDays 60, 2 lessons with their refs, `coming_soon:!0` → status `coming_soon`, a course with `showcase` and no `days` → status `coming_soon` with zero lessons, `pregnancy` true for ids matching `/^trimester_\d$|^pregnancy_/`.
- [ ] **Step 3:** Run `pnpm --filter yoga-import test`. Expected: FAIL, functions not defined.
- [ ] **Step 4:** Implement both functions in `src/extract.ts` (brace-matched walk of the object literal, ignoring braces inside backtick strings) and a CLI that writes the three JSON files. Slugs replace `_` with `-`.
- [ ] **Step 5:** Run the test (PASS), then run the extract against the real bundle. Check the output against the spec's table: 9 categories, 55 courses, Meru Dhanda 60 lessons, Yathaparu 23, Prenatal Third Trimester 70, six playlist-only courses `coming_soon`. For lessons missing inside a live course (for example Yathaparu days 24 to 30), emit the day with `videoRef: null`.
- [ ] **Step 6:** In `challenge.json`, write `recommend` from the level-recommendation code in the bundle. If it cannot be recovered, use: experience answer 1→Seedling, 2→Sapling, 3→Warrior, 4→Phoenix, lowered one level when the daily-time answer is "15–20 mins". Record which was used in `README.md`.
- [ ] **Step 7:** Grep the three JSON files for `Aureva` and `Arpitha`-addressed WhatsApp text; remove brand mentions from any customer-facing string. `pnpm check`.

### Task 2: Flags, tables, migration, security rules

**Files:**
- Create: `packages/db/src/schema-yoga.ts`, `packages/db/sql/05_yoga.sql`, `packages/db/migrations/0012_yoga.sql`
- Modify: `packages/core/src/feature-flags.ts`, `packages/db/src/schema.ts` (last line `export * from './schema-yoga';`), `packages/db/src/apply-sql.ts` (`'05_yoga.sql'` in `FILES`), `packages/db/migrations/meta/_journal.json`
- Test: `apps/api/src/feature-flags.test.ts`

**Interfaces — produces these Drizzle tables** (ids `uuid` default random; `createdAt`/`updatedAt` as in `schema-blog.ts`):

| Export / table | Columns |
|---|---|
| `yogaCategories` `yoga_categories` | `slug` unique, `name`, `position` |
| `yogaCourses` `yoga_courses` | `slug` unique, `title`, `subtitle`, `description`, `keywords` text, `lengthDays` int, `categoryId` → categories, `status` (`live` \| `coming_soon` \| `hidden`), `position` |
| `yogaLessons` `yoga_lessons` | `courseId` cascade, `dayNumber` int, `title` nullable, `videoProvider` nullable, `videoRef` nullable, `status` (`ready` \| `coming_soon`); unique (`courseId`, `dayNumber`) |
| `yogaPriceOptions` `yoga_price_options` | `courseId` cascade, `label`, `amount` int paise, `accessDays` int, `isActive` bool, `position` |
| `yogaEnrolments` `yoga_enrolments` | `customerId` uuid not null → `profiles.id` with `onDelete: 'cascade'` (`profiles.id` is the auth user id), `courseId`, `status` (`pending` \| `active` \| `cancelled`), `startsAt`, `endsAt`, `endedReason`; unique (`customerId`, `courseId`) |
| `yogaPayments` `yoga_payments` | `enrolmentId`, `priceOptionId`, `provider` default `razorpay`, `providerOrderId` unique, `providerPaymentId`, `amount`, `currency` default `INR`, `accessDays` (snapshot), `status` (`created` \| `captured` \| `failed`), `capturedAt` |
| `yogaLessonProgress` `yoga_lesson_progress` | `enrolmentId` cascade, `dayNumber`, `completedAt`; primary key (`enrolmentId`, `dayNumber`) |
| `yogaChallengeRuns` `yoga_challenge_runs` | `customerId` (as above), `level`, `quizAnswers` jsonb, `startedOn` date, `endedAt` nullable |
| `yogaChallengeCheckins` `yoga_challenge_checkins` | `runId` cascade, `dayNumber`, `mood` int, `energy` int, `waterGlasses` int, `sleepHours` numeric, `dietNote` nullable, `completedAt`; primary key (`runId`, `dayNumber`) |

"Expired" is not stored: an enrolment is usable when `status = 'active'` and `endsAt > now`.

- [ ] **Step 1: Write the failing test** in `feature-flags.test.ts`: `resolveFeatureFlags([])` has `yoga_courses === false` and `yoga_payments === false`; `isFeatureFlagKey('yoga_courses')` is true.
- [ ] **Step 2:** Run `pnpm --filter api test`. Expected: FAIL.
- [ ] **Step 3:** Declare both flags in `FEATURE_FLAGS` (`defaultEnabled: false`). Labels: "Yoga courses", "Yoga payments". Run the test: PASS.
- [ ] **Step 4:** Write `schema-yoga.ts` and add the re-export line. Run `pnpm db:generate`; rename the generated file to `0012_yoga.sql` and set the journal tag to `0012_yoga` (see how `BLOG.md` records the blog's journal entry). Append to the migration: `INSERT INTO "feature_flags" ("key","enabled") VALUES ('yoga_courses', false), ('yoga_payments', false) ON CONFLICT ("key") DO NOTHING;`
- [ ] **Step 5:** Write `05_yoga.sql`, idempotent, guarded with `to_regclass` like `04_blog.sql`. RLS on all nine tables. Public read: categories; courses where `status <> 'hidden'`; price options where `is_active`; lessons **without** exposing video columns (no anon/authenticated policy on `yoga_lessons`; the API is the only reader). Own-rows read (`customer_id = auth.uid() or public.is_staff()`): enrolments, runs; progress, payments and check-ins through their parent. No write policies.
- [ ] **Step 6:** `pnpm db:migrate` and `pnpm --filter @store/db sql` against the dev database; confirm the nine tables and two flag rows exist. `pnpm check`.

### Task 3: Rules as pure functions

**Files:**
- Create: `apps/api/src/lib/yoga.ts`
- Test: `apps/api/src/yoga.test.ts`

**Interfaces — produces:**

```ts
export const LESSON_WAIT_MS = 20 * 60 * 60_000;
export const CHALLENGE_DAYS = 21;
export const CHALLENGE_LEVELS = ['seedling', 'sapling', 'warrior', 'phoenix'] as const;
export type LessonState = 'done' | 'open' | 'waiting' | 'locked' | 'coming_soon';
export function lessonStates(
  lessons: { dayNumber: number; status: 'ready' | 'coming_soon' }[],
  completed: { dayNumber: number; completedAt: Date }[],
  now: Date,
): { dayNumber: number; state: LessonState; opensAt: Date | null }[];
export function enrolmentUsable(e: { status: string; endsAt: Date | null }, now: Date): boolean;
export function extendAccess(currentEndsAt: Date | null, accessDays: number, now: Date): { startsAt: Date; endsAt: Date };
export function challengeDayNumber(startedOn: string /* YYYY-MM-DD */, now: Date): number; // 1-based, may exceed 21
export function challengeCalendar(startedOn: string, checkedInDays: number[], now: Date):
  { dayNumber: number; state: 'completed' | 'today' | 'skipped' | 'upcoming' }[];
export function recommendLevel(answers: Record<string, number>): (typeof CHALLENGE_LEVELS)[number];
export const completeLessonInput, enrolInput, verifyInput, startChallengeInput, checkinInput; // zod
```

- [ ] **Step 1: Write the failing tests**, one per rule, with these cases:
  - `lessonStates`: nothing completed → day 1 `open`, day 2 `locked`. Day 1 completed 19 h ago → day 2 `waiting` with `opensAt` = completion + 20 h; 20 h ago → `open`. A `coming_soon` day 2 between ready days 1 and 3 → day 3 opens from day 1's completion. A course whose lessons are all `coming_soon` → every state `coming_soon`, none `open`.
  - `enrolmentUsable`: `pending` false; `active` with `endsAt` one second ago false; `active` with `endsAt` ahead true.
  - `extendAccess`: `(null, 30, now)` → starts now, ends now + 30 days; `(now + 10 days, 30, now)` → ends now + 40 days; `(now − 5 days, 30, now)` → ends now + 30 days.
  - `challengeDayNumber('2026-12-06', new Date('2026-12-06T18:29:00Z'))` is 1 and with `T18:31:00Z` is 2 (00:01 on 7 Dec in India).
  - `challengeCalendar`: start 3 days ago with check-ins on days 1 and 3 → day 2 `skipped`, day 4 `today`, day 5 `upcoming`, 21 entries.
  - `recommendLevel`: the rule recorded in `tooling/yoga-import/data/challenge.json`.
  - `checkinInput`: mood and energy 1 to 5, `waterGlasses` 0 to 20, `sleepHours` 0 to 24, `dietNote` at most 500 characters; rejects unknown keys.
- [ ] **Step 2:** Run `pnpm --filter api test`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `lib/yoga.ts`. No database access in this file.
- [ ] **Step 4:** Run the tests: PASS. `pnpm check`.

### Task 4: Public and customer course API

**Files:**
- Create: `apps/api/src/routes/yoga.ts`
- Modify: `apps/api/src/index.ts` (import and `await app.register(yogaRoutes);` beside `blogRoutes`)
- Test: `apps/api/src/yoga.test.ts` (shape helpers)

**Interfaces:**
- Consumes: Task 2 tables; Task 3 `lessonStates`, `enrolmentUsable`, zod inputs; `requireAuth` / `getAuthUser` from `lib/auth.ts`; `isFeatureEnabled`.
- Produces (every route 404s while `yoga_courses` is off):

| Route | Auth | Response |
|---|---|---|
| `GET /v1/yoga/catalog` | none | `{ categories: { slug, name, courses: CourseSummary[] }[] }`, hidden courses omitted |
| `GET /v1/yoga/courses/:slug` | none | `CourseDetail` = `CourseSummary & { lessons: { dayNumber, title, status }[], priceOptions: { id, label, amount, accessDays }[] }` (active options only; **no video fields**) |
| `GET /v1/yoga/slugs` | none | `{ slug, updatedAt }[]` for the sitemap |
| `GET /v1/yoga/me/enrolments` | customer | `{ courseSlug, title, usable, endsAt, completedDays, lengthDays }[]` |
| `GET /v1/yoga/me/courses/:slug` | customer | `{ enrolment: { usable, endsAt } \| null, days: { dayNumber, title, state, opensAt }[] }` |
| `GET /v1/yoga/me/courses/:slug/days/:day` | customer | `{ dayNumber, title, state, video: { provider, ref } \| null }`; `403 { error: 'no_access' }` without a usable enrolment; `403 { error: 'locked' }` unless state is `open` or `done` |
| `POST /v1/yoga/me/courses/:slug/days/:day/complete` | customer | body `{ watched?: boolean }` → `{ days: […] }`; `409 { error: 'watch_required' }` when videos are on, the lesson has a video and `watched` is not true |

`CourseSummary` = `{ slug, title, subtitle, description, keywords, lengthDays, status, enrollable: boolean, priceFrom: { amount, accessDays } | null }`. `enrollable` is true only for a live course with at least one ready lesson and one active price option.

Videos are "on" when the `settings` row with key `yoga` has `{ "videosEnabled": true }`; default off. While off, `video` is always `null`.

- [ ] **Step 1: Write failing tests** for two pure helpers exported from the route file: `toCourseSummary(row, lessons, options)` (`enrollable` false with zero ready lessons; `priceFrom` is the cheapest active option) and `lessonPayload(lesson, state, videosEnabled)` (`video` null when off or when the lesson has no ref).
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement the routes. Rate limits: public reads use the default; `complete` 30 a minute per customer. Completing an already completed day returns the current state without changing `completedAt`.
- [ ] **Step 4:** Tests PASS. Start the API (`pnpm --filter api dev`) with the flag on in the dev database and check with `curl`: catalog lists nothing yet (seed comes in Task 7), a customer route without a token returns 401, and with the flag off every route returns 404. `pnpm check`.

### Task 5: Enrolment payment

**Files:**
- Create: `apps/api/src/lib/yoga-payments.ts`, `apps/api/src/lib/emails/yoga-enrolment.ts`
- Modify: `apps/api/src/routes/yoga.ts`, `apps/api/src/routes/webhooks.ts`, `apps/api/src/jobs/reconcile-payments.ts`
- Test: `apps/api/src/yoga-payments.test.ts`

**Interfaces:**
- Consumes: `razorpay.createOrder`, `razorpayConfigured`, `razorpayKeyId`, `fetchPayment`, `verifyPaymentSignature` from `lib/razorpay.ts`; `extendAccess`.
- Produces:

```ts
export function decideConfirmation(
  pay: { status: string; amount: number; currency: string },
  gateway: { amount?: number; currency?: string },
): 'confirm' | 'noop' | 'mismatch';
export async function confirmYogaPayment(providerOrderId: string, opts: {
  providerPaymentId?: string; amount?: number; currency?: string;
  log?: { info: (m: string) => void; error: (e: unknown) => void };
}): Promise<'confirmed' | 'noop' | 'missing' | 'mismatch'>;
export async function yogaPaymentsForReconcile(start: Date, end: Date): Promise<DbPayment[]>;
```

- Routes (404 while `yoga_payments` is off; 503 `prepaid_unavailable` when Razorpay is not configured):
  - `POST /v1/yoga/enrol` (customer) body `{ priceOptionId }` → `{ paymentId, razorpayOrderId, amount, currency, keyId, courseTitle }`. `409 { error: 'not_enrollable' }` unless the course is `enrollable`.
  - `POST /v1/yoga/enrol/verify` (customer) body `{ paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }` → `{ status: 'confirmed' | 'noop', endsAt }` or `202 { status: 'pending' }`; the same error codes as `/v1/checkout/verify`.

- [ ] **Step 1: Write failing tests** for `decideConfirmation`: status `captured` → `noop` (Review Focus 1); `created` with equal amount and currency → `confirm`; amount 199900 against gateway 249900 → `mismatch`; currency `INR` against `USD` → `mismatch` (Review Focus 2); gateway amount undefined → `confirm`.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3:** Implement `lib/yoga-payments.ts`. `confirmYogaPayment` runs in one transaction with the payment row locked `FOR UPDATE`: on `confirm` it marks the payment `captured`, sets the enrolment `active` and writes `startsAt`/`endsAt` from `extendAccess(enrolment.endsAt, pay.accessDays, now)`. Returns `missing` when no row has that `providerOrderId`. After commit it sends the confirmation email (course title, access until date, link to `/yoga/courses/<slug>`; no health wording), following the existing templates in `lib/emails/`.
- [ ] **Step 4:** Implement the two routes. `enrol` upserts the (customer, course) enrolment as `pending` if none exists, creates the Razorpay order with `notes: { yogaPaymentId }`, and stores `amount` and `accessDays` copied from the price option. `verify` mirrors `/v1/checkout/verify` (`routes/checkout.ts` L636 on) and checks the payment row belongs to the caller.
- [ ] **Step 5: Webhook hook.** In `routes/webhooks.ts`, inside the `payment.captured` / `order.paid` branch, when no `payments` row matches `providerOrderId`, call `confirmYogaPayment(providerOrderId, { providerPaymentId, amount, currency, log })` and log a `mismatch`. In the `payment.failed` branch, also mark a matching `yoga_payments` row `failed`. Refund events are not handled for yoga (refunds are manual).
- [ ] **Step 6: Reconciliation hook.** In `jobs/reconcile-payments.ts`, append `await yogaPaymentsForReconcile(start, end)` to `paymentRows` where they are first loaded, so both the gateway lookups and the `reconcile({ … dbPayments: paymentRows })` call see them (`start` and `end` are the job's window bounds). Map each yoga payment to `DbPayment` with `orderId` = the enrolment id and `orderNumber` = `YOGA-<course slug>`. Add a test in `yoga-payments.test.ts` that `reconcile()` (from `lib/reconcile.ts`) given one captured gateway payment and the matching mapped yoga row reports no `missing_in_db` difference. Open Admin → Reconciliation and confirm a yoga row renders without a broken order link; if the page links `orderId`, skip the link when `orderNumber` starts with `YOGA-` (one more hook line).
- [ ] **Step 7:** Tests PASS. With Razorpay test keys and both flags on: enrol, pay with a test card, call verify, and confirm the enrolment is active; replay the webhook body and confirm `endsAt` does not move. `pnpm check`.

### Task 6: Challenge API

**Files:**
- Modify: `apps/api/src/routes/yoga.ts`
- Test: `apps/api/src/yoga.test.ts`

**Interfaces:**
- Consumes: `challengeDayNumber`, `challengeCalendar`, `recommendLevel`, `startChallengeInput`, `checkinInput`.
- Produces (customer sign-in unless noted; gated by `yoga_courses` only; no payment):
  - `GET /v1/yoga/me/challenge` → `{ run: { id, level, startedOn, finished: boolean } | null, today: number | null, calendar: […] }`
  - `POST /v1/yoga/me/challenge` body `{ level, quizAnswers? }` → same shape. Ends any open run (`endedAt = now`, rows kept) and starts a new one with `startedOn` = today in India.
  - `POST /v1/yoga/challenge/recommend` body `{ quizAnswers }` → `{ level }` (no sign-in; nothing stored; 10 a minute per IP)
  - `POST /v1/yoga/me/challenge/checkin` body per `checkinInput` → same shape as GET. Always for today's day; `409 { error: 'finished' }` after day 21; a second check-in the same day replaces the first.

- [ ] **Step 1: Write the failing test** for a pure `challengeView(run, checkins, now)` helper: no run → `{ run: null, today: null, calendar: [] }`; a run started 25 days ago → `finished: true`, `today: null`.
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement the helper and routes; check-in bodies are never logged (confirm against `lib/log-redact.ts`, and add the route to its redaction list if bodies are logged by default). **Step 4:** PASS, `pnpm check`.

### Task 7: Seed the catalogue

**Files:**
- Create: `tooling/yoga-import/src/seed.ts`

**Interfaces:**
- Consumes: Task 1 JSON, Task 2 tables (`@store/db`).

- [ ] **Step 1:** Implement `pnpm --filter yoga-import seed`: upsert categories and courses by slug; lessons by (course, day) with `videoProvider: 'vimeo'` and `status: 'ready'` when `videoRef` is set, else `coming_soon`; a "1 month" price option (`accessDays: 30`, `amount` 249900 for `pregnancy` courses, 199900 otherwise, active) on every live course; a "3 months" option (`accessDays: 90`, 349900, **inactive**) on non-pregnancy live courses. Re-running changes nothing an admin has edited: existing rows are left alone unless `--force` is passed.
- [ ] **Step 2:** Run it against the dev database. Check: `GET /v1/yoga/catalog` returns 9 categories; Meru Dhanda has 60 lessons and `priceFrom.amount` 199900; Prenatal Third Trimester 249900; Bladder Control is `coming_soon` and not `enrollable`. `pnpm check`.

### Task 8: Admin API and permissions

**Files:**
- Create: `apps/api/src/routes/admin-yoga.ts`
- Modify: `apps/api/src/lib/permissions.ts`, `apps/api/src/routes/admin.ts` (register `yogaAdminRoutes` beside `appointmentAdminRoutes`)
- Test: `apps/api/src/permissions.test.ts`, `apps/api/src/yoga.test.ts`

**Interfaces — produces:**
- Permissions: `'yoga.read': ALL`, `'yoga.manage': MANAGERS`, `'yoga.health': MANAGERS`.
- Routes under `/v1/admin/yoga`, each declared with `perm(...)`:

| Route | Permission | Notes |
|---|---|---|
| `GET /courses`, `GET /courses/:id` | `yoga.read` | includes lessons (with video fields) and all price options |
| `POST /courses`, `PATCH /courses/:id` | `yoga.manage` | audited; slug locked once the course is live |
| `PUT /courses/:id/lessons` | `yoga.manage` | body `{ lessons: { dayNumber, title?, videoProvider?, videoRef?, status }[] }`; replaces the list, audited; day numbers unique and at least 1 |
| `PUT /courses/:id/prices` | `yoga.manage` | body `{ options: { id?, label, amount, accessDays, isActive }[] }`; `amount` at least 100, audited with before and after |
| `GET /enrolments?q=&courseId=&status=` | `yoga.read` | `q`: digits search phone, text searches name and email (as `parseAppointmentSearch` does); rows carry `usable`, `endsAt`, `completedDays`, `lengthDays` |
| `POST /enrolments/:id/access` | `yoga.manage` | body `{ action: 'grant', days, reason } \| { action: 'end', reason }`; audited with `auditInTx` |
| `GET /challenge/runs?q=` | `yoga.read` | level, start date, days completed; **no tracker values** |
| `GET /challenge/runs/:id/checkins` | `yoga.health` | tracker values and quiz answers; each call writes an audit row, as `admin-prescriptions.ts` L146 on does for prescription views |

- [ ] **Step 1: Write failing tests:** in `permissions.test.ts`, `can('staff','yoga.read')` true, `can('staff','yoga.manage')` false, `can('staff','yoga.health')` false, `can('manager','yoga.health')` true. In `yoga.test.ts`, the exported zod schemas `lessonsPutInput` (rejects duplicate day numbers and day 0) and `pricesPutInput` (rejects `amount` 99 and non-integers).
- [ ] **Step 2:** Run: FAIL. **Step 3:** Implement. **Step 4:** PASS. Start the API and confirm it boots (the admin plugin refuses to start if any route lacks a permission). `pnpm check`.

### Task 9: Storefront client, flag read, navigation, hub and catalogue

**Files:**
- Create: `packages/storefront-kit/src/yoga.ts`, `apps/storefront/src/lib/yoga.ts`, `apps/storefront/src/content/yoga.ts`, `apps/storefront/src/app/yoga/page.tsx`, `apps/storefront/src/app/yoga/courses/page.tsx`, `apps/storefront/src/app/yoga/courses/[slug]/page.tsx`, `apps/storefront/src/components/yoga/{course-card,course-search,price-tag}.tsx`
- Modify: `packages/storefront-kit/src/api.ts` (`yoga: createYogaApi(request)`), `packages/storefront-kit/src/index.ts`, `apps/storefront/src/content/site.ts`, the component that renders `mainNav` (find with `grep -rn mainNav apps/storefront/src/components/layout`), `apps/storefront/src/app/sitemap.ts`

**Interfaces:**
- Consumes: Task 4 routes.
- Produces: `createYogaApi(request)` with `catalog()`, `course(slug)`, `slugs()`, and bearer-taking `myEnrolments`, `myCourse`, `lesson`, `completeLesson`, `enrol`, `verifyEnrolment`, `challenge`, `startChallenge`, `recommendLevel`, `checkin`; exported types mirroring the API shapes. In `apps/storefront/src/lib/yoga.ts`: `getYogaEnabled(): Promise<boolean>`, `getYogaCatalog()`, `getYogaCourse(slug)`, `getYogaSlugs()`, cached with `'use cache'` and tag `yoga` in the way `lib/blog.ts` caches the blog.

- [ ] **Step 1:** Run the `ui-ux-pro-max` skill for "yoga therapy courses catalogue and lesson player" against `docs/design-system.md`; note any additions to that file. List the shadcn components needed (accordion, badge, card, input, progress, radio-group, skeleton, dialog) and add missing ones with `npx shadcn@latest add <name>` from `apps/storefront`.
- [ ] **Step 2:** Write the kit client and types. `getYogaEnabled` reads `storeApi.features()` on the server with a 60-second cache life and returns false on any error or when no API URL is set.
- [ ] **Step 3:** Navigation: keep `site.yoga` as the old external link; add `site.yogaPath = "/yoga"`. Where `mainNav` is rendered, the Yoga item uses `/yoga` (internal) when `getYogaEnabled()` is true, otherwise the old link. With the flag off the three pages call `notFound()`.
- [ ] **Step 4:** Build `/yoga` (hub): intro, the therapist's profile, the 9 categories linking into the catalogue, the challenge teaser, "how it works", safety points and the 8 FAQs, with text in `content/yoga.ts` rewritten under the Keva name (no "Aureva"; do not paste Aureva's sentences unchanged where they name the brand or its prices for other products). FAQ structured data matches the visible text.
- [ ] **Step 5:** Build `/yoga/courses`: categories with their courses; client-side search over title, subtitle, description and keywords; "coming soon" courses listed without a price or link to pay; each card shows length in days and `priceFrom` as "₹1,999/month".
- [ ] **Step 6:** Build `/yoga/courses/[slug]`: title, description, length, day list from `lessons` (title or "Day N", "coming soon" marked), price options. `generateMetadata` with a unique title and description; `Course` structured data; `notFound()` for unknown or hidden slugs. The Enrol button and the enrolled view are added in Task 10.
- [ ] **Step 7:** Sitemap: when `getYogaEnabled()`, add `/yoga`, `/yoga/courses`, `/yoga/challenge` and one entry per slug from `getYogaSlugs()`.
- [ ] **Step 8:** Run the storefront (`pnpm --filter storefront dev`) with the flag on and check the three pages at 360 px and desktop widths, keyboard focus on search and cards, and contrast against the design system checklist. Turn the flag off: pages 404 and the nav shows the old link. `pnpm check`.

### Task 10: Enrol and lesson player

**Files:**
- Create: `apps/storefront/src/components/yoga/{enrol-button,course-progress,lesson-player,video-frame}.tsx`, `apps/storefront/src/app/yoga/courses/[slug]/day/[day]/page.tsx`
- Modify: `apps/storefront/src/app/yoga/courses/[slug]/page.tsx`, `apps/storefront/next.config.ts` (`https://player.vimeo.com` in `frame-src`)

**Interfaces:**
- Consumes: kit yoga client; `openRazorpay` (already exported from the kit's `react` entry; see how `react/checkout.ts` L123 calls it); the session hook `components/store/account/account-view.tsx` uses; `LOGIN_PATH` from `lib/auth.ts`.

- [ ] **Step 1:** `EnrolButton` (client): signed out → link to `LOGIN_PATH` with a return path. Signed in → `enrol(priceOptionId)`, `openRazorpay` with the returned order, then `verifyEnrolment`; on `pending` poll `myCourse` every 3 s for up to 60 s. While `yoga_payments` is off (enrol returns 404) show "Enrolment opens soon" instead of a pay button. Errors are shown beside the button with a retry.
- [ ] **Step 2:** `CourseProgress` (client) on the course page for an enrolled customer: days with their state, "opens at <time>" for `waiting`, access-until date, and a "Renew" action that reuses `EnrolButton` when access has ended.
- [ ] **Step 3:** Player page, `robots: { index: false }`, rendered client-side from `lesson(slug, day)`. `VideoFrame`: when `video` is null show a placeholder panel ("Video coming soon") and allow "Mark day complete"; when present embed `https://player.vimeo.com/video/<ref>` and enable the button only after the player's `ended` event, sending `watched: true`. A `no_access` or `locked` response shows the reason with a link back to the course.
- [ ] **Step 4:** Run with both flags on and Razorpay test keys: enrol, pay, land on day 1, mark complete, see day 2 `waiting` with its time. Set the enrolment's `endsAt` to the past in the database: the lesson URL shows "access ended", and after paying again day 2 is still the next day (Review Focus 5). `pnpm check`.

### Task 11: Challenge pages

**Files:**
- Create: `apps/storefront/src/content/yoga-challenge.ts` (from `tooling/yoga-import/data/challenge.json`), `apps/storefront/src/app/yoga/challenge/page.tsx`, `apps/storefront/src/app/yoga/challenge/day/[day]/page.tsx`, `apps/storefront/src/components/yoga/{level-picker,level-quiz,challenge-calendar,daily-session,tracker-form}.tsx`

**Interfaces:**
- Consumes: Task 6 routes through the kit client.

- [ ] **Step 1:** `/yoga/challenge` (indexed): what it is, the four levels with minutes a day and intensity, "Join the challenge". No medal, no photo check-in, no delivery address.
- [ ] **Step 2:** Join flow (signed in): pick a level directly, or answer the 5 questions and get `recommendLevel`'s answer with the option to choose another; then `startChallenge`.
- [ ] **Step 3:** Participant view: 21-day calendar (completed, today, skipped, upcoming), "Start day N", and "Restart" behind a confirm dialog.
- [ ] **Step 4:** Daily session page (not indexed), steps: talk (title from `talks[day − 1]`, video placeholder), practice (the pose list with Sanskrit and English names, video placeholder), tracker form (mood and energy as 1 to 5 radio groups with text labels, water, sleep hours, optional diet note), done. Submitting calls `checkin`. Form values are sent in the request body only.
- [ ] **Step 5:** Privacy check: in `components/analytics/site-analytics.tsx`, and `packages/storefront-kit/src/next/posthog.tsx`, read how PostHog is initialised (no masking or no-capture marker is set there today). Add PostHog's `ph-no-capture` class to the quiz and tracker forms, and if session replay is enabled anywhere, exclude `/yoga/challenge/*` from it. Confirm no answer appears in the URL.
- [ ] **Step 6:** Run through a full day at 360 px with keyboard only. `pnpm check`.

### Task 12: Admin section, YOGA.md and wrap-up

**Files:**
- Create: `apps/admin/src/lib/yoga-api.ts`, `apps/admin/src/pages/yoga/{routes.tsx,YogaCourses.tsx,YogaCourseForm.tsx,YogaEnrolments.tsx,YogaChallenge.tsx}`, `YOGA.md`
- Modify: `apps/admin/src/App.tsx` (`{yogaRoutes((page) => <Protected>{page}</Protected>)}`), `apps/admin/src/components/Layout.tsx`, `docs/plans/2026-12-08-yoga-courses.md` (status line), `docs/feature-flags.md` (the two flags)

**Interfaces:**
- Consumes: Task 8 routes; `api` from `apps/admin/src/lib/api.ts`; the patterns in `pages/blog/` and `pages/Appointments.tsx`.

- [ ] **Step 1:** `yoga-api.ts`: types and TanStack Query hooks; every mutation invalidates all yoga queries (as `blog-api.ts` does).
- [ ] **Step 2:** Nav entry in `Layout.tsx`: `{ to: '/yoga', label: 'Yoga', icon: <a lucide icon>, flags: ['yoga_courses'], children: [{ to: '/yoga/enrolments', label: 'Enrolments', … }, { to: '/yoga/challenge', label: 'Challenge', … }] }`.
- [ ] **Step 3:** Pages: Courses list (status, lessons ready of total, price); Course form with three parts (details, lessons table with day, title, video reference and status, price options); Enrolments (search box, course filter, columns customer, course, paid until, days completed, with Grant and End access dialogs that require a reason); Challenge (participants; "View answers" visible to managers only and calling the audited route). Staff without `yoga.manage` see the lists read-only.
- [ ] **Step 4:** Run the admin (`pnpm --filter admin dev`): change a price and confirm the storefront course page shows it after the cache window; grant 7 days of access and confirm the customer can open day 1; confirm an audit row exists for each write and for "View answers".
- [ ] **Step 5:** Write `YOGA.md` in the structure of `BLOG.md`: what the module is, the yoga-only files by area, the hook-lines table (one row per engine file listed in the File map, with the exact line), how to seed, the two flags and the `settings` key `yoga.videosEnabled`, how refunds are done (Razorpay dashboard, then End access), and the go-live order: flag `yoga_courses` on → Vimeo account moved and `videosEnabled` true → flag `yoga_payments` on → aurevayoga.com redirected using `tooling/yoga-import/data/redirects.json`.
- [ ] **Step 6:** Final check: `pnpm check` from the repo root; `grep -rni aureva apps/storefront/src apps/admin/src apps/api/src/lib/emails` returns nothing; with both flags off the storefront, API and admin behave exactly as before this work. Report the branch as local and unpushed.

---

## Open items carried from the spec

- GST treatment and invoices are set aside; no tax fields are added to `yoga_payments` in version 1.
- The six playlist-only courses stay "coming soon" until the Vimeo account shows their day counts; lessons are then added in the admin.
- The challenge's talk and practice videos do not exist yet; both steps show placeholders.
