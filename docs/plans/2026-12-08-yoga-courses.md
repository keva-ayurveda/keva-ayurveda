# Yoga on kevaayurveda.com: courses and 21-day challenge (version 1)

Status: superseded by the 16 Dec design, `docs/plans/2026-12-16-yoga-aureva-integration.md` (Keva sells, Aureva Yoga delivers; lessons and the challenge were removed). Kept as history. Earlier status: built on branch `feature/yoga`, local and unpushed. Plan IDs: WEB-09, DEC-19, GAP-14 (Keva Platform Plan, 01 §9.7).
This goes beyond WEB-09 as written there (content pages plus an enquiry type) and should be recorded in the
plan as a change request.

## Why

Aureva Yoga (aurevayoga.com) is shutting down. Its yoga programme moves into kevaayurveda.com and is
offered under the Keva name; the Aureva name is not used. Keva has permission to reuse the content.
Payments go through Keva's own Razorpay account, the same one the store uses. Aureva has no active
members, so no accounts, subscriptions or progress are migrated.

Version 1 moves two parts of the Aureva site: **Courses** (`/courses`, `/course/<id>`) and the
**21-Day Challenge** (`/challenge`). Everything else waits.

## Goals

- A visitor can browse yoga courses on Keva, pay, and follow a course day by day.
- A visitor can join the 21-day challenge and complete a daily session with trackers.
- Keva staff can see, in the admin, which customer is enrolled in which course, until when, and how far
  they have got; and can edit courses, lessons and prices without a developer.
- Course names, descriptions, lengths and prices are the same as on Aureva.

## Not in version 1

Live classes; the Bronze, Silver and Gold pregnancy plans and the ₹50,000 Prenatal Yoga Programme (all
include live classes); auto-renewing payments; sending pose videos for review; the photo check-in and
social sharing in the challenge; the physical medal and its delivery address; the wellness check; the
pregnancy guides; the AI chat; the health-history form; gift and referral codes; the partner dashboard;
Australian dollar prices.

## Must not happen

- A price or an access decision taken from the browser. The API computes the amount from the stored price and
  decides access from the enrolment.
- Tracker or quiz answers (health data) reaching analytics, logs, URLs or ad pixels.
- "Aureva" appearing in customer-facing text.
- Yoga code scattered through engine files. It follows the blog and chatbot pattern below.

## Approaches considered

1. **Sell courses as store products** through the cart and checkout. Rejected: a course has lessons, an
   access period and progress, which the product and order tables cannot hold, and checkout expects a
   delivery address. The `requires_shipping` column exists but nothing reads it.
2. **Keva-owned yoga module with its own tables, API routes and admin pages** (chosen). Same pattern as
   the blog (`BLOG.md`) and chatbot (`CHATBOT.md`): yoga-only files, a short list of hook lines in engine
   files recorded in a new `YOGA.md`, and a feature flag that is off by default. Payment reuses the
   existing Razorpay client and webhook.
3. **Keep the Aureva app running and link to it.** Ruled out by the shutdown.

## What gets built

### Storefront pages (`apps/storefront`)

| URL | Page | Indexed |
|---|---|---|
| `/yoga` | Hub: what it is, the therapist, course categories, the challenge, prices, FAQ | Yes |
| `/yoga/courses` | Catalogue: 9 categories, search by condition or course name, "coming soon" courses listed without a buy button | Yes |
| `/yoga/courses/<slug>` | Course page: description, length, what each week covers if known, price, Enrol button; for an enrolled customer, the day list and progress | Yes |
| `/yoga/courses/<slug>/day/<n>` | Lesson player | No |
| `/yoga/challenge` | Challenge: levels, quiz, and for a participant the 21-day calendar | Yes |
| `/yoga/challenge/day/<n>` | Daily session | No |

The "Yoga" navigation item points to `/yoga` instead of the external link (`src/content/site.ts`).
Pages use the existing design system (`docs/design-system.md`) and shadcn components. Customers sign in
with Keva's existing sign-in.

### Lesson rules (same as Aureva)

- Day 1 is open on enrolment. A day opens when the previous day is marked complete.
- The next lesson opens 20 hours after the previous one was completed.
- A day can be marked complete only after the video has been watched to the end. While a lesson has no
  playable video (see Videos), this check is skipped.
- All three rules are enforced by the API, not only in the page.

### Challenge (same as Aureva, minus medal and photo)

- Four levels: Seedling (15–20 min a day, gentle), Sapling (20–30), Warrior (30–40, intermediate),
  Phoenix (40–60, advanced).
- A 5-question quiz (main concern, how long, yoga experience, daily time, goal) recommends a level; the
  customer can pick another.
- Each day: a short talk (21 titles from the Aureva page), the guided practice, then a tracker (mood,
  energy, water, sleep hours, optional diet note).
- A calendar shows completed, today, skipped and upcoming days. The customer can restart.

### Prices and payment

Pricing is per course, per month, as each Aureva course card shows it (confirmed by Keva, 8 Dec 2026):

| Course | Price |
|---|---|
| Pregnancy courses (Prenatal Second Trimester, Prenatal Third Trimester, Pelvic Pain in Pregnancy) | ₹2,499 a month |
| Every other course | ₹1,999 a month |

A customer enrols in one course and pays for one month of access to it. A course longer than a month is
paid for again to continue. Enrolling in a second course is a second payment. Each course holds its own
price options (price in paise, access length), editable in the admin; the monthly option is seeded for
every live course. Aureva's data also has a "3 months, ₹3,499" option that could not be seen on a course
card; it is seeded on non-pregnancy courses but inactive, for Keva to switch on. Payment is one-time
through Razorpay; paying again extends access from the current end date (from today if it has lapsed),
and progress is kept.

How payment works, given the engine as it is:

- The API creates the Razorpay order with `razorpay.createOrder` (as `routes/checkout.ts` does) for the
  price option's stored price, and records it in a **yoga payments table**. The engine's `payments` table cannot
  be reused: its `order_id` is required and tied to store orders (`schema.ts` L647).
- A yoga verify route, mirroring `/v1/checkout/verify` (signature, fetch payment, amount check), activates
  the enrolment straight after payment.
- The Razorpay webhook is the fallback. Today it only looks up store payments (`routes/webhooks.ts`), so
  it gets one new branch that hands unmatched `payment.captured` / `order.paid` events to the yoga
  module. It stays inside the existing `webhook_events` de-duplication.
- Reconciliation (`lib/reconcile.ts`) reports any captured payment with no `payments` row as missing. It
  gets a hook so yoga payments are matched and shown, not flagged.
- An unpaid enrolment gives no access. Refunds in version 1 are issued by staff in the Razorpay
  dashboard, and staff end the access in the admin; the engine's refund flow is order-only.

**Payments stay switched off until lesson videos play.** The pages, sign-in, enrolment records and admin
can go live first; the Enrol button takes payment only once the Vimeo account is Keva's.

### Data (new tables, yoga-only schema file)

| Table | Holds |
|---|---|
| Courses | Slug, title, subtitle, description, search keywords (conditions), length in days, category, status (live, coming soon, hidden), order |
| Lessons | Course, day number, title, video reference (may be empty), status (ready, coming soon) |
| Price options | Course, label, price in paise, access length in days, active or not |
| Enrolments | Customer, course, price option, status (pending, active, expired, cancelled), start and end |
| Yoga payments | Enrolment, Razorpay order and payment ids, amount, status |
| Lesson progress | Enrolment, day, completed at |
| Challenge runs | Customer, level, quiz answers, start date, completed and skipped days |
| Challenge check-ins | Run, day, mood, energy, water, sleep hours, diet note |

Access is enforced in the API handlers (`requireAuth` in `apps/api/src/lib/auth.ts`); the API connects to
the database directly and bypasses row-level security. RLS policies are still added as a second layer, in
the `customer_id = auth.uid() or public.is_staff()` pattern of `packages/db/sql/01_rls.sql`.

Video references are returned only to an enrolled customer, never in the public course data. A lesson
marked "coming soon" is passed automatically, so a missing day does not block the days after it. Days and
expiry are counted in India time.

### Admin (`apps/admin`, new "Yoga" section)

- **Courses:** create and edit courses and their lessons, set status.
- **Prices:** edit each course's price options.
- **Enrolments:** list with search by name or mobile; shows the course, paid until, days completed;
  staff can grant or end access with a reason (audited).
- **Challenge:** participants with level, start date and days completed.

Permissions follow the prescriptions precedent (`lib/permissions.ts`, `routes/admin-prescriptions.ts`):
the enrolment list is readable by all staff roles; course, price and access changes are for managers and
are audited; tracker and quiz answers are managers-only and every view is audited. The roles today are
owner, manager and staff; there is no separate health-data role.

### Feature flags

Two flags, both off by default, declared in `packages/core/src/feature-flags.ts` with seeded rows
(`docs/feature-flags.md`, migration `0012_*`):

- `yoga_courses`: the pages, enrolment and admin section. While off, the API refuses yoga routes.
- `yoga_payments`: taking payment on the Enrol button.

The storefront has no server-side flag read today (flags are read in the browser by the chat and sign-in
components, and the navigation is static in `src/content/site.ts`). Version 1 adds one, used by the yoga
pages, the sitemap and the navigation link, so that with the flag off the pages return not-found and the
Yoga link keeps its old target.

### Engine files touched

Yoga-only files hold nearly everything. These engine files get hook lines, each recorded in `YOGA.md`:
`packages/core/src/feature-flags.ts`, `packages/db/src/schema.ts` (re-export), `packages/db/src/apply-sql.ts`,
the migrations journal, `apps/api/src/index.ts`, `apps/api/src/routes/webhooks.ts`,
`apps/api/src/lib/reconcile.ts`, `apps/api/src/lib/permissions.ts`, `apps/admin/src/App.tsx`,
`apps/admin/src/components/Layout.tsx` (nav entry, hidden by flag), `packages/storefront-kit` (API client).
This needs the same explicit approval the chatbot's engine edits had.

When videos go live, `player.vimeo.com` is added to `frame-src` in `apps/storefront/next.config.ts`.

## Content source

Aureva's source code and database are not being used. Courses, categories, lesson lists, challenge text
and prices are taken from what the published Aureva site shows, and seeded by a script.

State of the Aureva catalogue (55 courses in 9 categories):

| Group | Courses | Seeded as |
|---|---|---|
| Every day has a video | Meru Dhanda (60 days), Moola Bandha (60), Prenatal Third Trimester (70), Fertility Support (60) | Live |
| Nearly complete | Agnyaashayam (47 of 50), Svasthya (43 of 50), Shvaasa (29 of 30), Yathaparu (23 of 30) | Live, missing days shown as "coming soon" |
| Partly recorded | Prenatal Second Trimester (40 of 65), Pelvic Pain in Pregnancy (10 of 60), Yoga for Asthma (10 of 90), Detox Yoga (6 of 21), Yoga for Deep Sleep (5 of 30), General Health (4 of 30) | Live or coming soon: Keva decides |
| One playlist, not split by day | Post Natal Recovery (180 days, 3 playlists), Bladder Control, Pranayama Essentials, Fibromyalgia Support, Varicose Veins, Foot Pain Relief | Needs the day count from the Vimeo account |
| Listed as coming soon, no content | 35 courses (for example PCOS, first trimester, diabetes, post-surgery rehab, elderly yoga) | Coming soon |

Challenge: the level, quiz, talk titles and pose names exist. The daily talk video is a placeholder on
Aureva itself ("Vimeo embed · coming soon").

## Videos

The lesson videos sit in Aureva's Vimeo account, which will be moved to Keva later. Until then the
player shows a placeholder for every lesson. The video references seen on the Aureva site are stored
with each lesson so they work once the account is Keva's, or can be replaced in the admin.

## Decided by Keva (8 Dec 2026)

- The 21-day challenge is free; it needs sign-in only, and no enrolment or payment.
- Prices are per course, as on each Aureva course card.
- Refunds: staff issue them from the Razorpay dashboard and end the access in the admin. No automated
  refund in version 1.
- GST treatment and invoices are set aside for now; prices are shown as on Aureva.
- No physical medal. Videos are placeholders until the Vimeo account moves.

## Calls made here, to confirm

- Partly recorded courses are seeded as live with missing days marked, so nothing is lost; Keva can
  switch any course to coming soon in the admin. The six playlist-only courses are seeded as coming soon
  until the Vimeo account gives their day counts.
- Challenge practice: the pose sequence shown on the Aureva page is seeded as the daily practice. A day
  counts as skipped when its India-time calendar day passes with no check-in. Restart begins a new run
  and keeps the old one.
- The customer gets a confirmation email after payment.
- The Aureva redirect list is kept separately from `redirects.json` (which is path-only on the Keva host)
  and includes `/kevaayurveda`.
- PostHog autocapture and session replay are checked so tracker and quiz inputs are never captured.
- URLs are under `/yoga/`.
- Player and daily-session pages are not indexed.
- When aurevayoga.com is pointed at Keva, its 36 URLs redirect to the matching `/yoga/` pages. The
  redirect list is produced here; the domain change is done by the domain owner.

## Left to the builder

- Table and column names, API route shapes, and the admin page layout.
- How watch-to-the-end is detected once a video host is configured.
- The seed script's format.

## Rules that apply

- No commit until asked. Follow the Keva Platform Plan: 04 for health data and roles, 05 for URLs,
  sitemap and schema, 06 for design.
- `pnpm check` passes. Boundaries: the storefront never imports `@store/db`.
- Every hook line added to an engine file is listed in `YOGA.md`.
