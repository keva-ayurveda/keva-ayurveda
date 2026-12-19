# Yoga (Keva-owned)

Yoga therapy courses sold on Keva and delivered by Aureva Yoga. Built in this repo, not in the commerce engine.
Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise read-only here.
This file lists exactly what yoga adds there, so the hooks can be re-applied after an engine merge conflict.

Design: `docs/plans/2026-12-16-yoga-aureva-integration.md`. Task plan: `docs/plans/2026-12-16-yoga-aureva-plan.md`.
The first design (`docs/plans/2026-12-08-yoga-courses.md`) is superseded.
Status: built on branch `feature/yoga-aureva`, local and unpushed. Nothing has been run against a real database,
Razorpay, Aureva or a browser yet; see "Before go-live".

## What it is

- **Keva sells.** A catalogue at `/yoga/courses` and one page per course. A signed-in customer pays once through
  Razorpay (one-time order). The price comes from the course row on the server, never from the browser.
- **Aureva Yoga delivers.** After a payment is confirmed, Keva's server calls Aureva's enrolment API. Aureva creates
  the patient's account and emails a login link. Lessons, videos and progress live on Aureva, not on Keva.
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

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`). The API caches them for 30 seconds.
Set the two variables only on the API host (Render dashboard; `render.yaml` lists the names with `sync: false`).
Never put the key in the repo, a test, the browser or a log line. The API redacts `api_key` in logs.

## Yoga-only files (never conflict with the engine)

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-yoga.ts`, `packages/db/migrations/0013_yoga_aureva.sql` (+ `meta/0013_snapshot.json`), `packages/db/migrations/0012_yoga.sql`, `packages/db/sql/05_yoga.sql`, `packages/db/src/yoga-migration.test.ts` |
| API lib | `apps/api/src/lib/aureva.ts`, `yoga.ts`, `yoga-aureva.ts`, `yoga-aureva-rules.ts`, `yoga-course.ts`, `yoga-admin.ts`, `yoga-payments.ts`, `yoga-razorpay.ts`, `lib/emails/yoga-enrolment.ts` |
| API routes | `apps/api/src/routes/yoga.ts`, `yoga-enrol.ts`, `admin-yoga.ts` |
| API job | `apps/api/src/jobs/yoga-aureva.ts` (retry of the Aureva send) |
| API tests | `apps/api/src/yoga.test.ts`, `yoga-payments.test.ts`, `yoga-aureva.test.ts`, `yoga-aureva-job.test.ts`, `yoga-razorpay.test.ts`, `aureva.test.ts` |
| Admin | `apps/admin/src/pages/yoga/*`, `apps/admin/src/lib/yoga-api.ts` |
| Storefront kit | `packages/storefront-kit/src/yoga.ts` |
| Storefront pages | `apps/storefront/src/app/yoga/*` (hub, courses, course) |
| Storefront components | `apps/storefront/src/components/yoga/*`, and the shared pieces `components/ui/{accordion,badge,dialog,input}.tsx` |
| Storefront content and lib | `src/content/yoga.ts`, `src/lib/yoga*.ts` |
| Importer | `tooling/yoga-import/` (catalogue capture, `data/*.json`, seed) |
| Docs | `docs/plans/2026-12-08-yoga-courses.md` (superseded), `docs/plans/2026-12-16-yoga-aureva-integration.md`, `docs/plans/2026-12-16-yoga-aureva-plan.md`, this file |

The importer's extractor (`tooling/yoga-import/src/extract.ts`, `cli.ts`) still models lessons and the challenge from
Aureva's old export. It is kept only as a record of the capture; the seed step ignores them.

## Hook lines in engine files (re-apply these after a conflict)

Every engine hook line carries a comment containing `yoga (client module, see YOGA.md)` (on the line or the line
above), except `_journal.json`, which cannot hold comments. Find them with
`grep -rn "yoga (client module" --include="*.ts" --include="*.tsx" --include="*.yaml" --include="*.sql" --include="*.css" . --exclude-dir=node_modules --exclude-dir=.next --exclude-dir=dist`.
Line numbers are as of this branch.

| File | Line | Hook |
|---|---|---|
| `.env.example` | 12-14 | marker comment and `AUREVA_ENROLMENT_URL=`, `AUREVA_API_KEY=` (empty; the grep above skips this file) |
| `render.yaml` | 104-108 | `AUREVA_ENROLMENT_URL` and `AUREVA_API_KEY` entries (`sync: false`) |
| `packages/config/src/env.ts` | 11-13 | `AUREVA_ENROLMENT_URL` and `AUREVA_API_KEY` in the env schema (both optional) |
| `packages/core/src/feature-flags.ts` | 44 | the `yoga_courses` and `yoga_payments` flag entries, marker on the line above (both `defaultEnabled: false`) |
| `packages/storefront-kit/src/index.ts` | 11 | `export * from './yoga';` |
| `packages/storefront-kit/src/api.ts` | 13, 428 | import and `yoga: createYogaApi(request)` |
| `packages/db/src/schema.ts` | 1178 | `export * from './schema-yoga';` (marker in the comment on this line) |
| `packages/db/src/apply-sql.ts` | 17 | `'05_yoga.sql'` at the end of `FILES` |
| `packages/db/migrations/meta/_journal.json` | 93, 100 | entries idx 12 (`0012_yoga`) and idx 13 (`0013_yoga_aureva`); no marker, JSON has no comments. Renumber if the engine adds its own `0012_*` or `0013_*`. |
| `apps/api/src/index.ts` | 13, 187 | import and `await app.register(yogaRoutes);` |
| `apps/api/src/routes/admin.ts` | 57, 432 | import and `await app.register(yogaAdminRoutes);` |
| `apps/api/src/routes/webhooks.ts` | 8, 181, 199 | import; `else` branch of the shop-payment lookup calls `confirmYogaPayment`; `payment.failed` calls `markYogaPaymentFailed` (both are no-ops when the yoga tables do not exist) |
| `apps/api/src/jobs/reconcile-payments.ts` | 25, 99 | import; `paymentRows.push(...yogaPaymentsForReconcile(start, end, gatewayOrderIds))` |
| `apps/api/src/jobs/index.ts` | 7, 21 | import and `startYogaAurevaRetry(log);` (the retry job) |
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
2. **One payment per course per customer.** A second Enrol on a course the customer already holds answers
   `409 already_enrolled`. A customer who paid but closed the tab gets the first payment confirmed, not a second order.
3. **A `failed` payment can still be confirmed.** Razorpay allows a retry on the same order, so a later capture is
   honoured (`apps/api/src/lib/yoga-payments.ts`, `decideConfirmation`). A different amount or currency is never auto-confirmed.
4. **A payment already taken is confirmed with `yoga_payments` off.** Only starting a new payment is blocked. The
   customer's `verify` call still works while `yoga_courses` is on, and the webhook confirms whatever the flags say.
5. **Aureva statuses** (the "Aureva" column in Admin → Yoga → Payments):
   - `pending`: paid, not yet sent, or waiting for the next retry.
   - `enrolled`: Aureva accepted the patient. The row also shows whether Aureva calls the course live or coming soon.
     If Aureva says the course is something else than Keva shows, Keva updates the course to match.
   - `already_enrolled`: on the first attempt this means the patient already had this course at Aureva before paying
     Keva. The row is highlighted: check, and refund if needed. On a retry or a resend it means the earlier attempt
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
8. **Cancel and refunds.** "Mark cancelled" (managers, with a reason) only changes the row and stops further retries.
   It does not refund and does not remove access at Aureva. Refunds are manual: refund in the Razorpay dashboard,
   mark the enrolment cancelled, then email Aureva to end the patient's access. A manual refund shows as a difference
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

## Seeding the catalogue

`tooling/yoga-import` holds the captured catalogue (`data/catalog.json`) and the seed script (`data/redirects.json` is
obsolete: Aureva's site stays up and delivers the courses, so it is not redirected). Each
course carries its Aureva course ID, status and price. Full options are in `tooling/yoga-import/README.md`.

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
