# Yoga: sell on Keva, deliver on Aureva (version 2)

Status: design approved by Keva, 16 Dec 2026. Replaces the delivery half of `docs/plans/2026-12-08-yoga-courses.md`
(version 1), which assumed Aureva Yoga was shutting down. Plan IDs: WEB-09, DEC-19 (Keva Platform Plan).

Lines marked **(our call)** were chosen by the developer, not stated by Keva. Correct any of them.

## Why

Aureva Yoga is staying. Its site keeps the videos, the patient login and the course progress. Keva becomes the
shop window and the till: a patient reads about a course on kevaayurveda.com, pays Keva through Keva's Razorpay,
and Keva's server tells Aureva to enrol them. Aureva then emails the patient a login link and the patient
follows the course on Aureva's site.

## Goals

- A visitor can browse the yoga courses on Keva and pay for one, once.
- Keva sets the price it sells each course at, in its own admin, and can lower it for a campaign (for example
  "Book your yoga on Keva, 10% off").
- Within seconds of a confirmed payment, the patient is enrolled at Aureva without anyone at Keva doing anything.
- Keva staff can see, in their own Yoga section of the admin, who paid for which course, how much, when, the
  Razorpay reference, the patient's contact details and whether the Aureva enrolment went through.
- The yoga pages look like the rest of the site (photo banner, icon cards, alternating bands), not a plain list of cards.

## Not in this version

- Monthly or renewing payments. Keva will ask Arpitha whether Aureva can end or extend access; until then a
  course is bought once.
- Lesson videos, day-by-day progress and the lesson player on Keva. Aureva has these.
- The free 21-day challenge on Keva. Aureva's API has no challenge, so it is removed here **(our call)**.
- Removing a patient's Aureva access after a refund. Aureva's API cannot do it; staff ask Arpitha.
- The catalogue sync from Aureva. It waits for Aureva's API; version 2 is built ready for it.
- Showing Aureva's price next to Keva's, coupon codes, and a dated automatic offer for yoga.
- Selling "coming soon" courses. Aureva would accept the enrolment and put the patient on a waitlist, but Keva
  shows these without a buy button, as today **(our call)**.

## Must not happen

- A payment taken that cannot be delivered. If the Aureva key is not configured, or the course has no Aureva
  course ID, the Enrol button does not take payment.
- A paid patient silently left without an Aureva enrolment. Every failure is recorded, retried, and visible in the admin.
- The Aureva API key in the browser, the repository, a log line or an error message.
- Patient details or the course name in analytics, ad pixels, URLs or logs. They go to Aureva and nowhere else.
- A price taken from the browser.
- The same patient charged twice for the same course.

## Constraints

- Aureva's API (supplied by Arpitha, summarised in "Aureva API reference" at the end): one JSON `POST`. It has
  no access length, no cancel and no status lookup. A repeat call for the same email and course is harmless.
- Keva customers mostly sign in with a WhatsApp code, so a profile often has no email. Aureva needs one.
- The Platform Plan (DEC-19) asks for a data-sharing agreement with Aureva before patient data is sent to them.
  This is Keva's to arrange before the payments flag is turned on.
- Yoga stays a Keva-owned module inside engine folders, recorded in `YOGA.md`, behind the existing flags
  `yoga_courses` and `yoga_payments` (both off today).
- Migration `0012_yoga.sql` is already in `main`. Tables are removed with a new migration, not by editing 0012.

## Approaches considered

1. **Keep version 1 and add the Aureva call** (lesson player and challenge stay, hidden). Least work now, but
   leaves about half the yoga code and four tables unused and still maintained through engine merges.
2. **Trim version 1 to a selling module and add the Aureva call** (chosen, 16 Dec). Catalogue, prices, Razorpay
   order/verify/webhook, reconciliation and the admin stay. Lessons, progress, the challenge and their screens
   are deleted. The Aureva enrolment is a new step after payment, with its result stored and retried.
3. **Link out to Aureva and let Aureva take the payment.** Ruled out: Keva takes the payment.

Keva picked one-time pricing and asked for the progress tables and dashboards to be removed, which is approach 2.

## What the patient sees

1. `/yoga` (redesigned, see below) and `/yoga/courses`: courses grouped by health concern, each with its length
   and price. Coming-soon courses are listed without a buy button.
2. `/yoga/courses/<slug>`: the course description, length, price and an **Enrol** button. Enrol needs a signed-in
   customer (as today).
3. Enrol opens a short form: full name, email, phone, filled in from the profile where known. Email is required.
   Under it, one line: "Your name, email and phone number are shared with Aureva Yoga, who deliver this course."
4. Razorpay payment, as today.
5. After payment: "You're all set. Check your email for a login link from Aureva Yoga." Keva also sends its own
   receipt email (course, amount paid, the same instruction). No access dates anywhere.
6. Coming back to the course page while enrolled: "You're enrolled. Your course is on Aureva Yoga" with a link to
   Aureva's site, instead of the Enrol button.

## Rules

- **One payment, one course, for good.** A customer with a paid enrolment in a course cannot buy it again.
- **No second charge while a first is unsettled.** Version 1 makes a fresh Razorpay order after 15 minutes even
  if an earlier one was paid but not yet confirmed (`reusableOrder`, old YOGA.md rule 10). Version 2 closes
  this: before making a new order for the same customer and course, the API asks Razorpay about the earlier
  unconfirmed order and, if it was paid, confirms that one instead **(our call)**.
- **A course can be bought when** it is live, has an Aureva course ID and has an active price. This replaces
  version 1's "has a ready lesson" test (`toCourseSummary`).
- **What is sent to Aureva** is the name, email and phone typed at enrol, stored on the enrolment. The profile is
  not overwritten.
- **Course mapping.** Each course carries an Aureva course ID, set from Arpitha's list (our slugs match with
  hyphens turned to underscores). A course without one cannot be sold. "Yoga for Asthma" is not in Aureva's
  list, so it is hidden until Arpitha gives an ID.
- **Live or coming soon** starts from Arpitha's list (17 live, 37 coming soon) and is editable in the admin.
  When Aureva's answer to an enrolment says otherwise, the course is updated to match **(our call)**.
- **When the Aureva call happens.** Straight after the payment is confirmed (by the customer's verify call or by
  the Razorpay webhook, whichever is first), outside the payment's database transaction. A failed call never
  undoes a payment.
- **Outcome stored on the enrolment:** `pending`; `enrolled` (with Aureva's `course_status` and `new_user`);
  `already_enrolled`; or `failed` (with the HTTP status and a short reason, never the key); plus attempt count
  and last attempt time.
- **"Already enrolled" on the first attempt** means the patient had this course at Aureva before paying Keva.
  It is stored as `already_enrolled` and highlighted in the admin so staff can check and refund if needed. On a
  retry or a resend it simply means the earlier attempt worked, and is stored as `enrolled` **(our call)**.
- **Retries.** A background job retries `pending` and `failed` enrolments that are paid, with growing gaps, for
  up to 24 hours **(our call)**. Timeouts, network errors, 429 and 5xx are retried. A 400 or 401 is not, since
  repeating cannot fix it; it waits for staff.
- **Staff action.** "Send to Aureva again" on an enrolment. Before sending, staff can correct the name, email
  or phone (a mistyped email is the likeliest failure); the change is written to the audit log. If the first
  attempt already created an Aureva account on the wrong address, staff tell Arpitha **(our call)**.
- **What the patient is told when it goes wrong.** The success screen and the receipt say "If the email has not
  arrived within an hour, contact us" with Keva's support contact. Nothing else is shown automatically; whether
  to refund is the staff's decision **(our call)**.
- **Coming-soon answer for a course sold as live.** Aureva still emails the patient and puts them on its
  waitlist. The admin row shows "coming soon" so staff can contact the patient.
- **Phone** is sent as the 10-digit Indian number, as in Aureva's example **(our call)**.
- **"Not in analytics, URLs or logs"** covers events tied to an identified patient (enrol, pay, success). Public
  course page addresses and the `YOGA-<slug>` reconciliation label stay as they are.
- **Refunds** stay manual: refund in Razorpay, mark the enrolment cancelled in the admin, email Arpitha to end
  the access at Aureva.
- **Switches.** `yoga_courses` shows the pages; `yoga_payments` allows buying. Payment also needs the Aureva key
  and URL in the API's environment.

## Prices

Decided by Keva, 16 Dec: prices are kept on Keva's side. Aureva's price is not stored or shown on Keva.

- **One price per course**, typed by staff in the admin's Courses tab. It is what the patient pays on Keva.
- **A "10% off on Keva" campaign** is run by lowering the course prices in the admin; the ad links straight to
  `/yoga` or a course page. There is no struck-through price, offer screen or coupon code in this version.
- **Where the amount comes from.** Only the API, from the stored price, when the Razorpay order is made. The
  browser sends the course, never an amount.
- **Each payment keeps the amount charged**, shown in the Payments tab.
- **A price change between opening the page and paying:** the order is made at the price current when Enrol is
  pressed. An unpaid order made at an older price is not reused.
- **A course with no price cannot be bought.**

## Course catalogue from Aureva (follow-up, needs Aureva to build an API)

Today Keva holds a copy of the course list captured once from Aureva's site, already out of date. Keva will ask
Arpitha for a read-only catalogue API: for each course its ID, title, subtitle, description, length, category,
status (live or coming soon).

When it exists:

- A scheduled job copies the catalogue into Keva's yoga tables (every hour **(our call)**) and on demand from an
  admin "Sync now" button. Keva's pages and checkout read only Keva's copy, so they keep working if Aureva's
  API is down.
- Synced: title, subtitle, description, length, category, status. A new course at Aureva appears
  on Keva; a course Aureva drops is hidden on Keva, never deleted (payments point at it).
- Still Keva's: the price, the page address (slug), whether a course is hidden on Keva, and an optional Keva
  wording of the description that replaces Aureva's text on the page (so Keva's pages need not repeat
  aurevayoga.com word for word).

Version 2 is built so this drops in: the admin's course fields that will later be synced are the same columns
the sync writes. Until then they are edited by hand.

## Admin: Yoga section

Two tabs (decided by Keva, 16 Dec):

- **Courses**: title, text, category, status, price, Aureva course ID. The lessons editor goes.
- **Payments**: one row per enrolment payment: date paid, patient name, email, phone, course, amount paid,
  payment status, Razorpay payment ID, Aureva status (enrolled, live or coming soon, failed with reason). Search by
  name, email or phone; filter by course and status; "Send to Aureva again"; "Mark cancelled".

Removed: the Challenge tab, the progress column and day list, "Grant access" and "End access" with day counts,
and the health-answers viewer with its `yoga.health` permission.

Yoga payments keep appearing in Admin → Reconciliation as `YOGA-<course slug>`.

## Redesign of the yoga pages

Today `/yoga` is text and bordered cards with no photo. It is rebuilt from the pieces the speciality and
treatment pages already use (`docs/design-system.md`), so it reads as part of the same site:

```
/yoga
┌──────────────────────────────────────────────────────────┐
│ Photo banner, dark panel over its lower edge             │
│ eyebrow · "Yoga therapy" title · intro · [Browse courses]│
├──────────────────────────────────────────────────────────┤
│ Facts row: 54 courses · 9 health concerns · guided daily │
├──────────────────────────────────────────────────────────┤
│ "Find a course for your concern"                         │
│ icon cards, one per category (icon, name, course count)  │
├───────────────────────── sage band ──────────────────────┤
│ Your therapist: photo left, name, role, facts right      │
├──────────────────────────────────────────────────────────┤
│ How it works: 4 numbered steps with line icons           │
│ choose → pay on Keva → email from Aureva Yoga → practise │
├───────────────────────── sage band ──────────────────────┤
│ Before you start (safety notes)                          │
├──────────────────────────────────────────────────────────┤
│ Questions (accordion) · closing "Talk to a doctor" band  │
└──────────────────────────────────────────────────────────┘
```

- `/yoga/courses` gets the banner-and-intro header of the disease list pages, then the search and the course
  cards by category (course cards gain a category icon).
- `/yoga/courses/<slug>` gets the treatment page's banner with a facts strip (length, level if known, price),
  the description, what you get, how access works, and the Enrol panel.
- The challenge teaser and every "watch here" line go. Copy now says the course is delivered by Aureva Yoga.
- Photos: the only yoga photo in the repo is `public/images/store/yoga-sunrise.webp`. It is used for the banner
  until Keva or Arpitha supplies photos (banner, therapist portrait). Until a portrait arrives the therapist
  block stays text-only.
- Built with the `ui-ux-pro-max` checklist and shadcn components, as `CLAUDE.md` requires: 360 px width,
  contrast, focus rings, 44 px touch targets, reduced motion.

## What is removed

| Area | Removed |
|---|---|
| Database (new migration) | `yoga_lessons`, `yoga_lesson_progress`, `yoga_challenge_runs`, `yoga_challenge_checkins`, `yoga_price_options`; their RLS in `05_yoga.sql` |
| API | lesson and progress routes, challenge routes, admin lesson/challenge/access routes, `lib/yoga-challenge.ts`, the lesson rules in `lib/yoga.ts`, the `yoga` settings row (`videosEnabled`) |
| Admin | Challenge screen, lessons editor, progress views, access dialogs |
| Storefront | `/yoga/courses/<slug>/day/<n>`, `/yoga/challenge*`, the lesson, video, challenge and tracker components, `content/yoga-challenge.ts`, the Vimeo entry in the CSP, challenge URLs in the sitemap |
| Importer | lesson and challenge seeding in `tooling/yoga-import` |

## What is added or changed

| Area | Change |
|---|---|
| Database | `yoga_courses.aureva_course_id`; on `yoga_enrolments`: patient name, email, phone, Aureva status, Aureva course status, attempts, last attempt time, last error. The enrolment's `starts_at` and `ends_at` columns stay (start is set at payment, end is unused) for a possible monthly model; `yoga_price_options` and the payment's `price_option_id` and `access_days` go, since the price now sits on the course **(our call)** |
| API | an Aureva client (URL and key from the environment, timeout, no key in logs); the enrol route takes and validates name, email, phone and refuses when the course is already bought, has no Aureva ID, or Aureva is not configured; confirmation triggers the Aureva call; a retry job in `apps/api/src/jobs`; admin list, resend and cancel routes |
| Prices | one price on each course, replacing version 1's list of price options per course. Starts at ₹2,499 (pregnancy courses) and ₹1,999 (others), today's "1 month" figures, until Keva enters the real ones. Done by a data migration (the seed never changes existing prices) |
| Course data | a data migration sets each Aureva course ID and status from the list below and hides "Yoga for Asthma"; the importer's catalogue file is updated to match |
| Email | the enrolment email becomes a receipt that points to Aureva's email; sent to the email given at enrol, not `profiles.email`. The test that forbids the word "Aureva" in it (`yoga-payments.test.ts`) is reversed |
| Config | `AUREVA_ENROLMENT_URL`, `AUREVA_API_KEY` in the API's environment (`render.yaml` as unsynced secrets) |
| Docs | `YOGA.md` rewritten for version 2 (hooks list, rules, go-live checks; its "local and unpushed" status line is out of date, the module is in `main`) |

## Left to the builder

- Exact column names and the retry schedule within "growing gaps, up to 24 hours".
- Whether the Aureva call sits in `confirmYogaPayment` or is queued for the job to pick up at once.
- Which icons go on which category.
- How the importer's data file is reshaped once lessons are gone.

## Before go-live

- [ ] Data-sharing agreement with Aureva (DEC-19); a line in Keva's privacy policy naming Aureva Yoga.
- [ ] One-time prices entered by Keva, and Aureva's agreement to the prices Keva sells at.
- [ ] Who bears the discount, and how Keva pays Aureva per enrolment (outside the software, but the payment
      records are what both sides will count from).
- [ ] Aureva's login page URL from Arpitha, for the "Your course is on Aureva Yoga" link.
- [ ] A course ID for "Yoga for Asthma", or it stays hidden.
- [ ] One test enrolment against Aureva with an inbox we can read (live course and coming-soon course), with
      Keva's go-ahead, since it creates a real Aureva account and sends a real email.
- [ ] A Razorpay test payment end to end; a forced Aureva failure showing up in the admin and being retried.
- [ ] The API key, which was shared in chat, stored only in the API host's environment.

## Aureva API reference (from Arpitha's documents, 16 Dec 2026)

`POST` to the enrolment URL (in the environment), `Content-Type: application/json`, no `Authorization` header:

```json
{ "api_key": "<secret>", "patient_name": "Full Name", "patient_email": "a@b.com", "patient_phone": "9876543210", "course_id": "meru_dhanda" }
```

`patient_phone` is optional; the rest are required.

| Answer | Body |
|---|---|
| 200, enrolled | `{ "success": true, "message": "Patient enrolled successfully", "course_id", "patient_email", "new_user": true or false, "course_status": "live" or "coming_soon" }` |
| 200, already enrolled | `{ "success": true, "message": "Already enrolled", "new_user": false }` (no `course_status`) |
| 400 | `{ "error": "Unknown course ID", "valid_course_ids": [...] }` |
| 401 | `{ "error": "Unauthorized" }` |

Timeouts, 429 and 5xx are not documented; they are treated as "try again".

**Live (17):** `meru_dhanda`, `yathaparu`, `moola_bandha`, `trimester_2`, `trimester_3`, `post_natal`,
`incontinence`, `agnyaashayam`, `svasthya`, `insomnia`, `pranayama_short`, `detox_yoga`, `fibromyalgia`,
`shvaasa`, `general_health`, `varicose_veins`, `pain_in_feet`.

**Coming soon (37):** `arthritis_care`, `trimester_1`, `pcos_yoga`, `pmos_yoga`, `menstrual_health`,
`infertility_yoga`, `pregnancy_back_pain`, `pregnancy_pelvic_pain`, `pregnancy_gdm`,
`pregnancy_placenta_previa`, `pregnancy_preeclampsia`, `pregnancy_breech`, `menopause_yoga`, `destress_yoga`,
`htn_yoga`, `ibs_yoga`, `digestive_health`, `diabetes_yoga`, `cholesterol_yoga`, `parkinsons_yoga`,
`paralysis_yoga`, `sciatica_yoga`, `yoddha_gym`, `yoddha_cricket`, `yoddha_running`, `yoddha_badminton`,
`post_hysterectomy`, `post_mastectomy`, `post_knee_replacement`, `post_hip_replacement`, `post_acl_repair`,
`post_hernia`, `post_bmt`, `post_cholecystectomy`, `post_whipples`, `seniors_yoga`, `chair_yoga`.

Each ID is our course slug with hyphens turned to underscores. Against the catalogue captured for version 1
(`tooling/yoga-import/data/catalog.json`, 55 courses, 14 live): six move to live (`post_natal`, `incontinence`,
`pranayama_short`, `fibromyalgia`, `varicose_veins`, `pain_in_feet`), two move to coming soon
(`infertility_yoga`, `pregnancy_pelvic_pain`), and `yoga-asthma` has no Aureva ID.

## Open with Aureva (Arpitha)

- Does Aureva access ever end, and can Keva end or extend it? (Decides whether monthly pricing is possible.)
- Can Aureva remove access after a refund?
- Does the patient's Aureva email say Keva's name, so they recognise it?
- Can Aureva provide the catalogue API described above, and by when?
