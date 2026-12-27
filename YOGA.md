# Yoga (Keva-owned)

Yoga therapy courses sold on Keva and delivered by Aureva Yoga. Built in this repo, not in the commerce engine.
Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise read-only here.
This file lists exactly what yoga adds there, so the hooks can be re-applied after an engine merge conflict.

Design: `docs/plans/2026-12-16-yoga-aureva-integration.md`. Task plan: `docs/plans/2026-12-16-yoga-aureva-plan.md`.
The first design (lessons, progress and a 21-day challenge on Keva) was scrapped; its tables were dropped by migration
0013 and its documents and capture tool removed.
Status: live since December 2026. Monthly access, renewals, removal on cancel and the course-list sync (Aureva API
2.1) were added on branch `feature/yoga-aureva-v2`; they have unit tests but have not been run against Aureva.

## What it is

- **Keva sells, by the month.** A catalogue at `/yoga/courses` and one page per course. The course price is for one
  month. A signed-in customer picks the months (1 by default; 2, 3, 6 or 12 offered, the API takes 1 to 12) and pays
  price x months through Razorpay (a one-time order each time; there is no automatic billing). The amount is worked
  out on the server from the course row, never taken from the browser.
- **Aureva Yoga delivers** (its API version 2.1, December 2026). After every confirmed payment, the first and each
  renewal, Keva's server calls Aureva's enrolment API with the months, the amount in rupees and the Razorpay payment
  ID. Aureva opens access for 31 days per month paid plus 3 spare days, counted from the day of the call, and emails
  a new patient a link to set a password. Lessons, videos and progress live on Aureva, not on Keva.
- **Access ends by itself.** When the months run out nothing is called: Aureva closes access and keeps the progress.
  Keva's course page then shows "Your access has ended" and a Renew button. Renew is also offered in the last 4 days
  (`RENEW_WINDOW_DAYS`), that is from day 30 of a one-month purchase (Keva's decision, 27 Dec 2026); earlier it is
  refused, because Aureva counts a renewal from the renewal day and does not add the days left (renewing on day 30
  loses at most one paid day). A renewal asks only for the months: the details first given are kept, so Aureva always gets the
  same email.
- **The catalogue follows Aureva's list.** A job reads Aureva's public course list every 6 hours
  (`AUREVA_COURSES_URL`). See rule 14.
- **Admin**: Admin → Yoga has two tabs. Courses (details, price, Aureva course ID, status) and Payments (every
  enrolment, with the payment and the Aureva result).
- The old lessons, progress and 21-day challenge are gone, and their tables are dropped by migration 0013.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `yoga_courses` | `feature_flags` table | Off (default): every `/v1/yoga` and `/v1/admin/yoga` route answers 404, the storefront yoga pages 404, the nav keeps the old external Yoga link, the sitemap lists nothing, the admin hides Yoga. |
| `yoga_payments` | `feature_flags` table | Off (default): a course cannot be bought (`POST /v1/yoga/enrol` answers 404, `routes/yoga-enrol.ts`). `verify` stays open. Needs `yoga_courses` too. |
| `AUREVA_ENROLMENT_URL` | API host environment | Aureva's enrolment address. |
| `AUREVA_API_KEY` | API host environment | Aureva's secret key. Without both variables, `enrol` answers 503 `yoga_delivery_unavailable` and nothing is sold. |
| `AUREVA_COURSES_URL` | API host environment | Aureva's public course list (no key). Empty: the catalogue is not synced. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`). The API caches them for 30 seconds.
Set the key only on the API host (Render dashboard; `render.yaml` lists it with `sync: false`). The two addresses are
public and `render.yaml` carries them: `https://aurevayoga.com/api/keva-enrollment` and
`https://aurevayoga.com/api/keva-courses`. The old `supabase.co` address is retired.
Never put the key in the repo, a test, the browser or a log line. The API redacts `api_key` in logs.

## Yoga-only files (never conflict with the engine)

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-yoga.ts`, `packages/db/migrations/0013_yoga_aureva.sql` (+ `meta/0013_snapshot.json`), `packages/db/migrations/0012_yoga.sql`, `packages/db/migrations/0020_yoga_renewals.sql` (+ `meta/0020_snapshot.json`), `packages/db/sql/05_yoga.sql`, `packages/db/src/yoga-migration.test.ts` |
| API lib | `apps/api/src/lib/aureva.ts`, `yoga.ts`, `yoga-aureva.ts`, `yoga-aureva-rules.ts`, `yoga-course.ts`, `yoga-course-sync.ts`, `yoga-admin.ts`, `yoga-payments.ts`, `yoga-razorpay.ts`, `yoga-notify.ts`, `lib/emails/yoga-enrolment.ts`, `lib/emails/yoga-reminder.ts` |
| API routes | `apps/api/src/routes/yoga.ts`, `yoga-enrol.ts`, `admin-yoga.ts` |
| API job | `apps/api/src/jobs/yoga-aureva.ts` (retry of the Aureva send), `jobs/yoga-course-sync.ts` (follows Aureva's course list), `jobs/yoga-reminders.ts` (hourly expiry reminders) |
| API tests | `apps/api/src/yoga.test.ts`, `yoga-payments.test.ts`, `yoga-aureva.test.ts`, `yoga-aureva-job.test.ts`, `yoga-razorpay.test.ts`, `aureva.test.ts`, `yoga-course-sync.test.ts`, `yoga-notify.test.ts` |
| Admin | `apps/admin/src/pages/yoga/*`, `apps/admin/src/lib/yoga-api.ts` |
| Storefront kit | `packages/storefront-kit/src/yoga.ts` |
| Storefront pages | `apps/storefront/src/app/yoga/*` (hub, courses, course) |
| Storefront components | `apps/storefront/src/components/yoga/*`, and the shared pieces `components/ui/{accordion,badge,dialog,input}.tsx` |
| Storefront content and lib | `src/content/yoga.ts`, `src/lib/yoga*.ts` |
| Importer | `tooling/yoga-import/` (saved catalogue `data/catalog.json` and its seed) |
| Docs | `docs/plans/2026-12-16-yoga-aureva-integration.md`, `docs/plans/2026-12-16-yoga-aureva-plan.md`, this file |

## Hook lines in engine files (re-apply these after a conflict)

Every engine hook line carries a comment containing `yoga (client module, see YOGA.md)` (on the line or the line
above), except `_journal.json`, which cannot hold comments. Find them with
`grep -rn "yoga (client module" --include="*.ts" --include="*.tsx" --include="*.yaml" --include="*.sql" --include="*.css" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist`.
Line numbers are as of this branch.

| File | Line | Hook |
|---|---|---|
| `.env.example` | 12-16 | marker comment and `AUREVA_ENROLMENT_URL=`, `AUREVA_API_KEY=`, `AUREVA_COURSES_URL=` (empty; the grep above skips this file) |
| `render.yaml` | 104-111 | `AUREVA_ENROLMENT_URL` and `AUREVA_COURSES_URL` (values), `AUREVA_API_KEY` (`sync: false`) |
| `packages/config/src/env.ts` | 11-14 | `AUREVA_ENROLMENT_URL`, `AUREVA_API_KEY` and `AUREVA_COURSES_URL` in the env schema (all optional) |
| `packages/core/src/feature-flags.ts` | 44 | the `yoga_courses` and `yoga_payments` flag entries, marker on the line above (both `defaultEnabled: false`) |
| `packages/storefront-kit/src/index.ts` | 11 | `export * from './yoga';` |
| `packages/storefront-kit/src/api.ts` | 13, 428 | import and `yoga: createYogaApi(request)` |
| `packages/db/src/schema.ts` | 1178 | `export * from './schema-yoga';` (marker in the comment on this line) |
| `packages/db/src/apply-sql.ts` | 17 | `'05_yoga.sql'` at the end of `FILES` |
| `packages/db/migrations/meta/_journal.json` | 93, 100 | entries idx 12 (`0012_yoga`), idx 13 (`0013_yoga_aureva`) and idx 20 (`0020_yoga_renewals`); no marker, JSON has no comments. Renumber if the engine adds its own `0012_*` or `0013_*`. |
| `apps/api/src/index.ts` | 13, 187 | import and `await app.register(yogaRoutes);` |
| `apps/api/src/routes/admin.ts` | 57, 432 | import and `await app.register(yogaAdminRoutes);` |
| `apps/api/src/routes/webhooks.ts` | 8, 181, 199 | import; `else` branch of the shop-payment lookup calls `confirmYogaPayment`; `payment.failed` calls `markYogaPaymentFailed` (both are no-ops when the yoga tables do not exist) |
| `apps/api/src/jobs/reconcile-payments.ts` | 25, 99 | import; `paymentRows.push(...yogaPaymentsForReconcile(start, end, gatewayOrderIds))` |
| `apps/api/src/jobs/index.ts` | 7-9, 23-26 | imports and `startYogaAurevaRetry(log);` (the retry job), `startYogaCourseSync(log);` (the course list), `startYogaReminders(log, app.log);` (expiry reminders) |
| `packages/db/src/schema-consent.ts` | `CONSENT_SOURCES`, `consents_source_check` | `'yoga_enrol'` (the enrol form's confirmations box); marker on the line above in the list (consent is itself Keva-owned, CONSENT.md) |
| `scripts/whatsapp-templates.mjs` | `ENGINE_EXPECTS` | `yoga_payment_received`, `yoga_renew_soon`, `yoga_access_ending` (marker on the line above) |
| `apps/api/src/lib/permissions.ts` | 130 | `yoga.read`, `yoga.manage` |
| `apps/api/src/lib/log-redact.ts` | 20 | `api_key` added to `SENSITIVE_KEYS` |
| `apps/api/src/lib/storefront-cache.ts` | 34, 60, 112, 130 | `YOGA_PREFIX`/`YOGA_TAG`; prefix in `PURGING_PREFIXES`; line 112 `purgeYogaTag()`, exported for the Aureva send; purge picks tag `yoga` for admin course writes (the Aureva send also calls `purgeYogaTag` when it corrects a course's status) |
| `apps/admin/src/App.tsx` | 26, 282 | import and `{yogaRoutes((page) => <Protected>{page}</Protected>)}` |
| `apps/admin/src/components/Layout.tsx` | 17, 97, 104 | `Flower2` icon import; the Yoga nav entry (shown only with `yoga_courses`) and its Payments child |
| `apps/admin/src/pages/Reconciliation.tsx` | 77 | a `YOGA-` row shows its label instead of linking to an order page |
| `apps/storefront/src/app/api/revalidate/route.ts` | 11 | `yoga` and `yoga:<slug>` tags allowed |

Storefront files with no marker (client-owned, listed for completeness): `src/app/sitemap.ts` (yoga URLs only while
`yoga_courses` is on), `src/content/site.ts` (`yogaPath`, `yogaProvider`, `YOGA_LABEL`, `navFor(yogaEnabled)`),
`src/components/layout/header.tsx` (takes `yogaEnabled`), `src/app/layout.tsx` (reads `getYogaEnabled()`).

Also touched, not hooks: `apps/api/src/feature-flags.test.ts`, `apps/api/src/permissions.test.ts` (tests for the
yoga keys), `docs/design-system.md`, `docs/feature-flags.md`, `pnpm-lock.yaml`.

## Rules an operator must know

1. **When a course sells.** Only when it is `live`, has an Aureva course ID, and has a price above zero. A
   coming-soon course shows no Enrol button and the API refuses it. Otherwise `POST /v1/yoga/enrol` answers `409 not_enrollable` and no order is made. The admin
   keeps "Live" disabled until a price and an ID are set. "Yoga for Asthma" has no Aureva ID and stays hidden.
2. **One enrolment per course per customer, many payments.** Each payment buys months of access; a renewal is another
   payment on the same enrolment. While more than 4 days of access remain, a second Enrol answers
   `409 already_enrolled`. A customer who paid but closed the tab gets that payment confirmed, not a second order.
   Each captured payment is sent to Aureva once (`yoga_payments.aureva_sent_at`); a repeat of the same payment is safe
   there because the Razorpay payment ID goes with it. Keva's `ends_at` is first its own estimate (31 days a month plus
   3) and is replaced by Aureva's `access_ends_at` when the send is answered.
3. **A `failed` payment can still be confirmed.** Razorpay allows a retry on the same order, so a later capture is
   honoured (`apps/api/src/lib/yoga-payments.ts`, `decideConfirmation`). A different amount or currency is never auto-confirmed.
4. **A payment already taken is confirmed with `yoga_payments` off.** Only starting a new payment is blocked. The
   customer's `verify` call still works while `yoga_courses` is on, and the webhook confirms whatever the flags say.
5. **Aureva statuses** (the "Aureva" column in Admin → Yoga → Payments):
   - `pending`: paid, not yet sent, or waiting for the next retry.
   - `enrolled`: Aureva accepted the patient ("Patient enrolled successfully", or "Access extended" for a renewal).
     The row also shows whether Aureva calls the course live or coming soon, the months paid and the access end date.
     If Aureva could not email the login link (`email_sent: false`), the row says so and the customer's course page
     shows how to set a password (`aurevayoga.com/forgot-password`, then `aurevayoga.com/login`).
     If Aureva says the course is something else than Keva shows, Keva updates the course to match.
   - `already_enrolled`: on the first attempt this means the patient already had this course at Aureva, with no end
     date, before paying Keva (Aureva changed nothing). The row is highlighted: check, and refund if needed. On a retry or a resend it means the earlier attempt
     worked, so it is stored as `enrolled`.
   - `failed`: the last attempt failed. The row shows a short reason word (for example `http_503`, `timeout`,
     `unknown_course`), never the key.
6. **Retries.** A background job retries `pending` paid enrolments after 1, 5, 15, 60, 180, 360 and 720 minutes, up to
   8 attempts (about 22 hours) (`lib/yoga-aureva-rules.ts`, `jobs/yoga-aureva.ts`). Timeouts, network errors, 429 and
   5xx are retried. A 400 or 401 is not retried: the row becomes `failed` and waits for staff, as does a row whose 8
   attempts are used up. A failed Aureva call never undoes a payment. While `AUREVA_ENROLMENT_URL` or `AUREVA_API_KEY`
   is missing nothing is sent and paid rows stay `pending`, so they go out once both are set again.
7. **Resend.** "Send to Aureva again" (managers) opens a dialog with the name, email and phone, editable, because a
   mistyped email is the likeliest failure. The change is written to the audit log. If an earlier attempt already
   created an Aureva account on the wrong address, ask Aureva to deal with it. A manual resend that fails with a
   temporary error (timeout, network, 429, 5xx) ends the automatic retries for that row: it is `failed`, and staff
   must resend again. Without the two Aureva variables the resend answers 503 `yoga_delivery_unavailable`.
8. **Cancel and refunds.** "Mark cancelled" (managers, with a reason) changes the row, stops further retries and asks
   Aureva to end the patient's access at once (`action: "remove"`); progress is kept there. The row shows the result:
   removed; never sent, so nothing to remove; Aureva has no Keva enrolment (404); or not removed, with "Remove access
   again" to retry. A 409 means the patient may also have access directly from Aureva: nothing was changed, email
   Aureva. It does not refund: refund in the Razorpay dashboard. When a monthly payment simply stops, do nothing.
   A cancelled customer who pays again gets a new access window. A manual refund shows as a difference
   in Admin → Reconciliation; yoga payments appear there as `YOGA-<course slug>`.
9. **An unfinished payment is not an enrolment.** A customer who started paying and never finished counts as not enrolled.
10. **Patient data.** Name, email, phone and the course bought never go to logs, analytics events, ad pixels or URLs.
    Logs carry ids only (`enrolmentId`, `yogaPaymentId`). The confirmation email's subject does not name the course
    (`lib/emails/yoga-enrolment.ts`). Aureva receives the name, email and phone, so a data-sharing agreement must be
    signed first (see "Before go-live").
11. **The course slug is locked while the course is live** (`409 slug_locked`, `routes/admin-yoga.ts`).
12. **Storefront freshness.** After an admin changes a course, the API asks the storefront to purge cache tag `yoga`.
    This needs `APP_BASE_URL` and `REVALIDATE_SECRET` on the API and `REVALIDATE_SECRET` on the storefront, as for the
    blog. After flipping `yoga_courses` (or `yoga_payments`), purge tag `yoga` (`POST /api/revalidate` with tags
    `["yoga"]`) or redeploy the storefront; otherwise the change can take up to 10 minutes to show. Not yet verified
    against a running site.
13. **Use "coming soon", not "hidden", for a course that has enrolments.** A hidden course answers 404 to everyone
    (`routes/yoga.ts`).

14. **The catalogue follows Aureva's list** (`lib/yoga-course-sync.ts`, every 6 hours and 90 seconds after the API
    starts). A course Keva knows by its Aureva ID follows Aureva between live and coming soon; a hidden course is
    never touched and a course without a price is never made live. A course held without an ID whose slug matches
    gets the ID. A course Keva does not know is added **hidden**, with Aureva's text and monthly price, in the first
    category: Aureva's list has no category, so staff place it and publish it in Admin → Yoga → Courses. Titles, text
    and prices of known courses are never changed, and nothing is deleted. Only sell courses Aureva marks live.

15. **Messages to the learner** (`lib/yoga-notify.ts`, added 28 Dec 2026). After each payment: the receipt email and
    the `yoga_payment_received` WhatsApp template. Before access ends: an email and a WhatsApp reminder once a day on
    each of the last 5 days (India calendar days; sent from 10:00 to 21:00 India time by the hourly job). Five days
    before, Renew is not open yet, so it says "from tomorrow" (`yoga_renew_soon`); from four days before it says
    renew now (`yoga_access_ending`), with a button to the course page. Nothing is sent on the last day itself, or
    for a cancelled or ended enrolment. Each reminder is recorded in `yoga_enrolments.notices` before it is sent, so
    it goes once; a renewal moves the end date and starts a fresh set. WhatsApp goes only if the enrol form's
    confirmations box was left ticked (saved as a consent, source `yoga_enrol`, CONSENT.md), the number has not
    sent STOP, and in test mode only to allowed numbers. The three templates are in `brand/whatsapp/templates.json`
    and must be approved by Meta on the real WhatsApp account before they can send; until then the WhatsApp sends
    fail and are recorded as failed, and the emails still go. The Renew window (rule on `RENEW_WINDOW_DAYS`) also
    counts India calendar days, so it opens at midnight four days before the end.

## Seeding the catalogue

`tooling/yoga-import` holds a saved catalogue (`data/catalog.json`) and the seed script, for filling an empty database;
the live catalogue then follows Aureva's list (rule 14). Each course carries its Aureva course ID, status and price. Full options are in `tooling/yoga-import/README.md`.

```bash
npx pnpm@9.15.9 --filter yoga-import seed --dry-run      # prints what would be written; never opens the database
npx pnpm@9.15.9 --filter yoga-import seed                # prints the target (host and database name) and the plan; writes nothing
npx pnpm@9.15.9 --filter yoga-import seed --yes          # inserts what is missing
npx pnpm@9.15.9 --filter yoga-import seed --yes --force  # also refreshes catalogue text on existing rows
```

A write needs `--yes`. `--force` refreshes catalogue text only; it never touches course status or an existing price.
Nothing is ever deleted. Needs `DATABASE_URL`.

## Before go-live

No real database, Razorpay account, Aureva account or browser was available while this was built. Tick each before
the flags are turned on.

- [ ] Data-sharing agreement with Aureva signed before any patient data is sent (DEC-19), and a line in Keva's privacy
      policy naming Aureva Yoga.
- [ ] `AUREVA_ENROLMENT_URL` and `AUREVA_API_KEY` set on the API host only. The key was shared in chat once, so store
      it only in the host's environment.
- [ ] Migration `0013_yoga_aureva.sql` applied (`pnpm db:migrate`, then `pnpm db:sql`). **It drops five tables**
      (`yoga_lessons`, `yoga_lesson_progress`, `yoga_challenge_runs`, `yoga_challenge_checkins`, `yoga_price_options`).
      Take a database backup first.
- [ ] Seed run for real (first `--dry-run`, then `--yes`).
- [ ] Final prices set in Admin → Yoga → Courses. Aureva has agreed to the prices Keva sells at.
- [ ] Who bears the discount, and how Keva pays Aureva per enrolment, agreed (outside the software; the payment
      records are what both sides count from).
- [ ] Aureva's login page URL for the "Your course is on Aureva Yoga" link.
- [ ] A course ID for "Yoga for Asthma" from Aureva, or it stays hidden.
- [ ] One real test enrolment end to end, with Aureva's agreement and an inbox we can read: it creates a real Aureva
      account and sends a real email. Use a live course. Also check that a coming-soon course shows no Enrol button and that `POST /v1/yoga/enrol` for it answers `409 not_enrollable`.
- [ ] A Razorpay test payment, a webhook replay, and a reconciliation run showing the `YOGA-<slug>` row.
- [ ] The three yoga WhatsApp templates (`yoga_payment_received`, `yoga_renew_soon`, `yoga_access_ending`) submitted
      and approved on the real WhatsApp account (`node scripts/whatsapp-templates.mjs brand/whatsapp/templates.json
      --only yoga_payment_received,yoga_renew_soon,yoga_access_ending`, see docs/whatsapp-templates.md).
- [ ] Storefront and admin pages viewed in a browser: 360 px width, keyboard use, contrast.
- [ ] A flag flip shows on the storefront within the expected time (rule 12), and the cache purges after an admin write.
- [ ] The enrol and admin routes have no database-level automated tests, so check by hand:
  - [ ] Pay once: one enrolment and one Aureva call.
  - [ ] Pay twice quickly: no second charge.
  - [ ] A failed Aureva call shows in the admin and is retried.
  - [ ] Resend with a corrected email works.
  - [ ] "Yoga for Asthma" stays hidden until Aureva gives it an ID.

## Go-live order

1. Back up, apply migration 0013 and `05_yoga.sql`, run the seed, set the two environment variables, set prices.
2. Work through the checklist above.
3. Flip `yoga_courses` on.
4. Flip `yoga_payments` on.

## Needs the clinic's confirmation

- The therapist facts on the hub page, exactly as in `apps/storefront/src/content/yoga.ts`.

## Open items

- GST and invoices are set aside; `yoga_payments` has no tax fields.
- Removing a patient's access at Aureva after a refund is not possible through Aureva's API; staff ask Aureva.
