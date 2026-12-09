# Yoga (Keva-owned)

Yoga therapy courses and a free 21-day challenge, built in this repo, not in the commerce engine. Part of it
lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise read-only here.
This file lists exactly what yoga adds there, so the hooks can be re-applied after an engine merge conflict.

Design: `docs/plans/2026-12-08-yoga-courses.md`. Task plan: `docs/plans/2026-12-09-yoga-courses-plan.md`.
Status: built on branch `feature/yoga`, local and unpushed. Nothing has been run against a database,
Razorpay or a browser yet; see "Before go-live".

## What it is

- **Courses**: a catalogue at `/yoga/courses`, one page per course, paid through Razorpay (one-time order),
  followed day by day in a lesson player. A paid enrolment gives access for a number of days.
- **21-day challenge**: free, at `/yoga/challenge`. A short quiz suggests a level, then a daily session and tracker.
- **Admin**: Admin → Yoga (courses, lessons, prices, enrolments, challenge participants).

## Switches

| Switch | Where | Effect |
|---|---|---|
| `yoga_courses` | `feature_flags` table | Off (default): every `/v1/yoga` and `/v1/admin/yoga` route answers 404, the storefront yoga pages 404, the nav keeps the old external Yoga link, the sitemap lists nothing, the admin hides Yoga. |
| `yoga_payments` | `feature_flags` table | Off (default): a paid course cannot be bought (`POST /v1/yoga/enrol` answers 404, `routes/yoga-enrol.ts`). `verify` stays open. Needs `yoga_courses` too. |
| `yoga` / `{ "videosEnabled": true }` | `settings` table, key `yoga` | On: lesson video embeds and the watch-to-the-end rule for completing a lesson. Off: lessons are completed without video. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`). The API caches them for 30 seconds.

## Yoga-only files (never conflict with the engine)

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-yoga.ts`, `packages/db/migrations/0012_yoga.sql` (+ `meta/0012_snapshot.json`), `packages/db/sql/05_yoga.sql` |
| API lib | `apps/api/src/lib/yoga.ts`, `yoga-course.ts`, `yoga-admin.ts`, `yoga-challenge.ts`, `yoga-payments.ts`, `lib/emails/yoga-enrolment.ts` |
| API routes | `apps/api/src/routes/yoga.ts`, `yoga-enrol.ts`, `yoga-challenge.ts`, `admin-yoga.ts` |
| API tests | `apps/api/src/yoga.test.ts`, `yoga-payments.test.ts` |
| Admin | `apps/admin/src/pages/yoga/*`, `apps/admin/src/lib/yoga-api.ts` |
| Storefront kit | `packages/storefront-kit/src/yoga.ts` |
| Storefront pages | `apps/storefront/src/app/yoga/*` (hub, courses, course, lesson day, challenge, challenge day) |
| Storefront components | `apps/storefront/src/components/yoga/*`, and the shared pieces `components/ui/{accordion,badge,dialog,input}.tsx` |
| Storefront content and lib | `src/content/yoga.ts`, `src/content/yoga-challenge.ts`, `src/lib/yoga*.ts` |
| Importer | `tooling/yoga-import/` (catalogue capture, `data/*.json`, seed) |
| Docs | `docs/plans/2026-12-08-yoga-courses.md`, `docs/plans/2026-12-09-yoga-courses-plan.md`, this file |

## Hook lines in engine files (re-apply these after a conflict)

Every engine hook line carries a comment containing `yoga (client module, see YOGA.md)` (on the line or the line
above), except `_journal.json`, which cannot hold comments. Find them with `grep -rn "see YOGA.md" apps packages`.
The storefront rows are client-owned files and are listed for completeness; some have no marker. Line numbers are as
of this branch.

| File | Line | Hook |
|---|---|---|
| `packages/core/src/feature-flags.ts` | 44 | the `yoga_courses` and `yoga_payments` flag entries, marker on the line above (both `defaultEnabled: false`) |
| `packages/db/src/schema.ts` | 1178 | `export * from './schema-yoga';` (marker on the line above) |
| `packages/db/src/apply-sql.ts` | 17 | `'05_yoga.sql'` at the end of `FILES` |
| `packages/db/migrations/meta/_journal.json` | 88 | entry idx 12, tag `0012_yoga` (no marker; JSON has no comments). Renumber if the engine adds its own `0012_*`. |
| `apps/api/src/index.ts` | 13, 186 | import and `await app.register(yogaRoutes);` |
| `apps/api/src/routes/admin.ts` | 57, 432 | import and `await app.register(yogaAdminRoutes);` |
| `apps/api/src/routes/webhooks.ts` | 8, 181, 199 | import; `else` branch of the shop-payment lookup calls `confirmYogaPayment`; `payment.failed` calls `markYogaPaymentFailed` (both are no-ops when the yoga tables do not exist) |
| `apps/api/src/jobs/reconcile-payments.ts` | 25, 99 | import; `paymentRows.push(...yogaPaymentsForReconcile(start, end, gatewayOrderIds))` (empty when the yoga tables do not exist) |
| `apps/api/src/lib/permissions.ts` | 130 | `yoga.read`, `yoga.manage`, `yoga.health` |
| `apps/api/src/lib/storefront-cache.ts` | 34, 60, 128 | `YOGA_PREFIX`/`YOGA_TAG`; prefix in `PURGING_PREFIXES`; purge picks tag `yoga` for yoga course writes (the purge now reads the path without its query string) |
| `apps/admin/src/App.tsx` | 26, 282 | import and `{yogaRoutes((page) => <Protected>{page}</Protected>)}` |
| `apps/admin/src/components/Layout.tsx` | 12, 18, 98 | `ListChecks`, `Flower2` icon imports; the Yoga nav entry, shown only with `yoga_courses` |
| `apps/admin/src/pages/Reconciliation.tsx` | 77 | a `YOGA-` row shows its label instead of linking to an order page |
| `packages/storefront-kit/src/api.ts` | 13, 428 | import and `yoga: createYogaApi(request)` |
| `packages/storefront-kit/src/index.ts` | 11 | `export * from './yoga';` |
| `apps/storefront/next.config.ts` | 43 | `https://player.vimeo.com` added to CSP `frame-src` (comment says "yoga:", not the full marker) |
| `apps/storefront/src/app/api/revalidate/route.ts` | 11 | `yoga` and `yoga:<slug>` tags allowed |
| `apps/storefront/src/app/sitemap.ts` | 3, 15, 23 | yoga URLs added only while `yoga_courses` is on (no marker; the comment says so) |
| `apps/storefront/src/content/site.ts` | 23, 74, 105, 160 | `yogaPath`, `YOGA_LABEL`, and `navFor(yogaEnabled)` (no marker) |
| `apps/storefront/src/components/layout/header.tsx` | 11, 145 | takes `yogaEnabled`, renders `navFor(...)` (no marker) |
| `apps/storefront/src/app/layout.tsx` | 12, 36 | root layout reads `getYogaEnabled()` and passes it to `Header` (no marker) |

Also touched, not hooks: `apps/api/src/feature-flags.test.ts`, `apps/api/src/permissions.test.ts` (tests for the new keys),
`docs/design-system.md`, `pnpm-lock.yaml`.

## Rules an operator must know

1. **A `failed` payment can still be confirmed.** Razorpay allows a retry on the same order, so a later capture
   is honoured (`apps/api/src/lib/yoga-payments.ts`, `decideConfirmation`). A different amount or currency is never auto-confirmed.
2. **A payment already taken is confirmed with `yoga_payments` off.** Only starting a new payment (`POST /v1/yoga/enrol`)
   is blocked. The customer's `verify` call still works while `yoga_courses` is on (it sits behind that flag), and the
   webhook confirms whatever the flags say (`routes/webhooks.ts`, `routes/yoga-enrol.ts`).
3. **Access windows.** A cancelled enrolment that is paid again, or granted days, gets a fresh window. An active
   one is extended from its current end date and keeps its start date (`lib/yoga-payments.ts`, `lib/yoga-admin.ts`).
4. **Refunds are manual.** Refund in the Razorpay dashboard, then use "End access" in Admin → Yoga → Enrolments.
   A manual refund shows up as a difference in Admin → Reconciliation; yoga payments appear there as `YOGA-<course slug>`.
5. **An unfinished payment is not an enrolment.** A customer who started paying and never finished counts as not
   enrolled; "End access" on such a `pending` enrolment is refused (`lib/yoga-admin.ts`).
6. **Health data.** Quiz answers are not stored: the site does not send them, and the API strips them from a start
   request if a client does (`lib/yoga.ts`, `startChallengeInput`). The `quiz_answers` column is unused. Daily tracker values are health data, visible only to managers
   (`yoga.health`) through "View answers", and each viewing writes an audit row (`routes/admin-yoga.ts`). Health data
   never goes into URLs, logs, analytics or emails. The confirmation email's subject does not name the course
   (`lib/emails/yoga-enrolment.ts`).
7. **One open challenge run per customer.** Starting a challenge and checking in take a per-customer advisory lock
   (`lockCustomer` in `routes/yoga-challenge.ts`), and a partial unique index (`yoga_challenge_runs_one_open_uq` on
   `customer_id` where `ended_at is null`, migration 0012) backs it up: a start that loses a race answers with the run
   that won. Any future code that creates or ends challenge runs should still take the same lock.
8. **The course slug is locked while the course is live** (`409 slug_locked`, `routes/admin-yoga.ts`).
9. **Storefront freshness.** After an admin changes a course, lessons or prices, the API asks the storefront to purge
   cache tag `yoga`. This needs `APP_BASE_URL` and `REVALIDATE_SECRET` on the API and `REVALIDATE_SECRET` on the
   storefront, as for the blog. After flipping `yoga_courses` (or `yoga_payments`), purge tag `yoga`
   (`POST /api/revalidate` with tags `["yoga"]`) or redeploy the storefront; otherwise the change can take up to
   10 minutes to show (the flag read has the blog's cache life, `lib/yoga.ts`). Not yet verified against a running site.
10. **Paid but not activated.** If the customer's verify call fails and the webhook has not arrived, the payment row
    stays `created` and the customer has no access. Admin → Reconciliation shows it as a `YOGA-<course slug>`
    `status_mismatch`. Nothing re-checks it automatically: wait for Razorpay's webhook retries (up to 24 hours) before
    using "Grant access". A webhook that lands after a grant extends the enrolment again, so one payment would give two
    windows; if you must grant sooner, grant only the days paid for and accept that a late webhook adds them again.
    Meanwhile the course page offers Enrol again, and after 15 minutes a second click creates a new order, so the
    customer could pay twice; refund the second payment in that case (rule 4).
11. **Use "coming soon", not "hidden", for a course that has enrolments.** A hidden course answers 404 to everyone,
    including paid learners (`routes/yoga.ts`), so hiding it locks them out of lessons they paid for.

## Seeding the catalogue

`tooling/yoga-import` holds the captured catalogue (`data/catalog.json`, `challenge.json`, `redirects.json`) and the
seed script. Full options are in `tooling/yoga-import/README.md`.

```bash
npx pnpm@9.15.9 --filter yoga-import seed --dry-run      # prints what would be written; never opens the database
npx pnpm@9.15.9 --filter yoga-import seed                # prints the target (host and database name) and the plan; writes nothing
npx pnpm@9.15.9 --filter yoga-import seed --yes          # inserts what is missing
npx pnpm@9.15.9 --filter yoga-import seed --yes --force  # also refreshes catalogue text on existing rows
```

A write needs `--yes`. `--force` refreshes catalogue text only; it never touches course status, attached videos or
existing prices. Nothing is ever deleted. Needs `DATABASE_URL`.

## Before go-live: checks that have not been run

No database, Razorpay account or browser was available while this was built. Tick each before the flag is turned on.

- [ ] Migration `0012_yoga.sql` and `packages/db/sql/05_yoga.sql` applied to a database (`pnpm db:migrate && pnpm db:sql`).
- [ ] Seed run for real (first `--dry-run`, then `--yes`).
- [ ] API booted with the yoga routes.
- [ ] Every route run against a database, including the transactions and advisory locks.
- [ ] A Razorpay test payment, a webhook replay, and a reconciliation run showing the `YOGA-<slug>` row.
- [ ] Storefront and admin pages viewed in a browser: 360 px width, keyboard use, contrast.
- [ ] A flag flip shows on the storefront within the expected time (see rule 9).
- [ ] Cache purge after an admin write.
- [ ] The Vimeo player messages (`ended`, progress) against a real embed.
- [ ] The catalogue's 7 to 8 digit video references may be Vimeo showcase ids, not video ids. Confirm with one real embed before `videosEnabled` is turned on.

## Needs the clinic's confirmation

- The therapist facts on the hub page, exactly as in `apps/storefront/src/content/yoga.ts`: "7.5 years at Narayana Health";
  "Trained BNYS intern doctors"; "Certified nutritionist"; "500-hour RYT, prenatal certified"; "Registered with Yoga Australia";
  "5,000+ patients"; "Co-author of Janani, a pregnancy journal".
- Challenge talk titles that read like claims (in `apps/storefront/src/content/yoga-challenge.ts`): day 5 "How sleep rebuilds what stress breaks";
  7 "Inflammation: the root cause of most pain"; 8 "The gut-brain connection and digestion yoga"; 9 "Stress hormones and how asana resets them";
  11 "The lymphatic system and detox poses"; 15 "How emotions store in the body as tension"; 16 "Water, hydration and joint health";
  18 "Mind-body unity: how thoughts affect tissue"; milder: 6 "Fascia: the hidden tissue yoga works on", 4 "Pain vs. sensation: learning the difference".
- The pregnancy line on the challenge pages (`challengePage.pregnancy` in the same file).

## Go-live order

1. Apply migration 0012 before or with the API deploy (`pnpm db:migrate`), then `05_yoga.sql` (`pnpm db:sql`); run the
   seed; work through the checklist above. The API tolerates the migration's absence: with no yoga tables the webhook
   and the nightly reconciliation skip yoga, and the yoga routes stay behind their off flags.
2. Flip `yoga_courses` on.
3. Move the Vimeo account, then set `videosEnabled` to true in the `settings` row `yoga`.
4. Flip `yoga_payments` on.
5. Redirect the old yoga site (aurevayoga.com) using `tooling/yoga-import/data/redirects.json`.

## Open items

- GST and invoices are set aside; `yoga_payments` has no tax fields in version 1.
- The six playlist-only courses stay "coming soon" until their lessons are added in the admin.
- The challenge's talk and practice videos do not exist yet; both steps show placeholders.
