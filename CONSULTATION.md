# Consultation booking (Keva-owned)

A `/book-consultation` page that takes a full booking request, optionally takes the online fee through Razorpay,
tells the patient by email and WhatsApp, and replaces the enquiry popup. Built in this repo, not in the commerce
engine. Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise
read-only here. This file lists exactly what the module adds there, so the hooks can be re-applied after an engine
merge conflict. Every hook line carries the marker `// consultation (client module, see CONSULTATION.md)`
(or the SQL/JSON equivalent where comments are not possible).

Design: `docs/plans/2026-12-19-consultation-booking.md`. Plan: `docs/plans/2026-12-19-consultation-booking-plan.md`.
Status: built on branch `feature/consultation-booking`. Nothing has been run against a real database, Razorpay,
Resend or WhatsApp; the checks are in "Go-live checks" at the end of this file.

The module has nothing to do with yoga: it imports nothing from any yoga file and depends on none. It only sits
beside yoga's hook lines in a few shared files.

## What it is

- A booking is a row in the existing `appointments` table. Module state lives under `answers._consultation`
  (payment state, and which messages were sent).
- `consultation_payments` holds the Razorpay order for a booking: one row per order, `captured_at` set when the
  payment is confirmed. Amounts are integer paise. Status is `created`, `captured`, `failed` or `refunded` (a CHECK
  constraint allows nothing else). Indexed by appointment and by `provider_payment_id` (refund events look rows up by it).
- Booking payment state (`answers._consultation.payment`): `pending` (payment window opened, not finished), `paid`,
  `unpaid` (booked without paying) or `refunded` (the whole payment was refunded).
- Fees are read on the server from the `settings` row `consultation`: `{ clinicFee, onlineFee }` in paise
  (50000 and 40000 seeded). No request field carries an amount. Managers edit them in Admin, Settings. The online fee
  must be at least ₹1 (100 paise, Razorpay's minimum order) and no fee may exceed ₹1,00,000.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `appointments` | `feature_flags` table (existing) | Gates the whole module. Off: every consultation route answers 404. |
| `consultation_payments` | `feature_flags` table | Off (default): `pay` answers 404 and `config` shows no fees. `verify` and `release` need only `appointments`, so money already taken still confirms. |
| `NEXT_PUBLIC_BOOKINGS_ENABLED=true` | storefront build variable | Without it the page is WhatsApp-only, whatever the flags say, and makes no API call (`apps/storefront/src/lib/store.ts:39`). |
| `NEXT_PUBLIC_API_URL` | storefront build variable | The API address. Empty: same as bookings off (WhatsApp-only). Both are read at build time, so a change needs a storefront rebuild. |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | API host environment | Without the keys `config` shows no fees and `pay` answers 503, even with the flag on. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`).

What the page does with `config`:

| `config` answer | Page |
|---|---|
| Fees (payments on) | "Pay ₹X now" and "Book now, pay at the clinic". |
| No fees | "Book now" only. |
| 404 (`appointments` off) | WhatsApp mode: name, phone, clinic, date, then a pre-filled WhatsApp message. No email field. |
| No answer within 8 s, offline, 429 or 5xx | "Book now" only (the API may be waking up). If `book` then fails, the page offers the WhatsApp link with the details filled in. |

The form asks for name, mobile number (a fixed +91 and 10 digits, the same field as the shop checkout), email (not
required), new or follow-up, concern, clinic and preferred date. It books clinic visits only: the "Online
Consultation" entry of `clinics` is left out of the list. It does not ask for a note or "how did you hear about us";
the API still accepts both (`note`, `heardFrom`) for other callers. A booking made while signed in carries the customer's id (`_consultation.userId`, set by the API from the sign-in,
never from the form). "Your appointments" on the account page (`GET /v1/consultation/mine`, component
`my-appointments.tsx`, one hook line in `account-view.tsx`) lists appointments (`kind = appointment`) of three kinds:
- booked on this page while signed in: full details;
- from the WhatsApp bot, sent from the account's verified number: full details (WhatsApp proves the sender);
- any other appointment whose email or phone is the account's verified one (a guest booking, the website chat, the
  old enquiry form): clinic, date, status and payment only, never the concern or visit type, because those contact
  details were typed in and not proven.
Only Supabase-verified email and phone are matched, phones on their last 10 digits, as the shop's order history does.
"Send me booking updates on WhatsApp" is ticked
by default and sent as `whatsappUpdates`; unticked, the booking is saved with `_consultation.whatsapp: false` and no
WhatsApp template is sent for it (the email still is).

## How a payment flows

1. The page asks `GET /v1/consultation/config`. With payments on and Razorpay configured it gets the two fees.
2. Pay: the API makes the Razorpay order first (amount from settings). Only then does it save the booking
   (payment `pending`) and the `consultation_payments` row together. If the order fails, nothing is saved and
   the page falls back to a plain booking.
3. The patient pays in the Razorpay window. The page calls `pay/verify` (signature checked, then the payment is
   read from Razorpay: captured, same order, amount and currency match). If the tab is closed, the
   `payment.captured` / `order.paid` webhook does the same.
4. Confirming marks the row `captured` (with `captured_at`), the booking "paid", and sends the "payment
   received" email and WhatsApp once. A plain booking sends "booking received" once.
5. A closed or failed window: `pay/release` (with the booking token) turns the booking back into a plain one.
   A retry ("Try again") never makes a second booking. It first asks Razorpay what happened on the earlier order:
   - a captured payment there is confirmed (answer `paid`), never charged again;
   - any other payment there that has not failed (in flight, authorized) gets the same order back;
   - if that lookup fails, the API answers 502 and makes no order; the page then offers only "Book without paying";
   - otherwise the earlier order is handed out again if it is under 15 minutes old and at the current fee; if it is
     older, was made at another fee, or all its payments failed, a **new order** is made at the current fee. This is
     the one way a booking can end up with two orders, and so possibly two payments (see Operator rules).
   - a booking that was refunded answers 409 `refunded`; the page says "This booking was refunded. Please book again."
6. Refunds are made in the Razorpay dashboard. `refund.processed` for the full amount marks the row `refunded` and the
   booking `refunded` (admin badge "Refunded ₹X"); a partial refund changes nothing and is logged (payment row id and
   the two amounts). Each refund is judged on its own amount, so several partial refunds that add up to the whole stay
   "Paid". An event without an amount counts as full.
7. The email and the WhatsApp message are sent side by side, each limited to 10 seconds, so one failing or hanging
   does not hold up the other. Nothing is sent for a refunded booking.

Where state lives: `answers._consultation` on the appointment; the table `consultation_payments`. The browser
holds a token; only its hash is stored.

### Rate limits (per IP, per minute)

| Route | Limit |
|---|---|
| `GET /v1/consultation/config` | 60 |
| `POST /v1/consultation/book` | 5 |
| `POST /v1/consultation/pay` | 5 |
| `POST /v1/consultation/pay/verify` | 20 |
| `POST /v1/consultation/pay/release` | 20 |
| `POST /v1/consultation/link` | 20 |
| `POST /v1/consultation/link/clinic` | 20 |

Admin: `GET` and `PUT /v1/admin/consultation/fees` (permissions `settings.read` and `settings.manage`).

## Paying for a chat booking (20 Dec 2026)

A consultation booked in the website chat or on WhatsApp ends with a choice: **Pay now** (the online fee, with the
saving shown) or **Pay at centre** (the clinic fee). Design: `docs/superpowers/specs/2026-12-20-chat-booking-payment-design.md`.

- **When.** Only when offers are possible: `appointments` and `consultation_payments` on, Razorpay keys set and a valid
  `consultation` fees row (`offerFees()` in `apps/api/src/lib/consultation-link.ts`). Otherwise the chat and WhatsApp
  behave exactly as before. Online consultations get no offer (`skipIf` in `brand/whatsapp/flow.json`), and neither do
  Treatments bookings (only the Consultation branch's save carries `payment`). A repeat of the same website-chat
  booking within 10 minutes is not saved again and gets no second offer.
- **The booking.** Saved as before (source `chatbot` or `whatsapp`), with the visit type and
  `_consultation.payment = 'offered'`. Payment states are now `offered` (chat booking, nothing chosen yet), `pending`,
  `paid`, `unpaid` and `refunded`. The state also records the menu step that saved it (`node`).
- **The thank-you comes after the choice.** The messages of the step that saves the booking (the menu's thank-you,
  "Thank you for sharing the details…" and "See you soon at Keva Ayurveda") are held back while an offer is made, and
  follow once the booking is confirmed: after Pay at centre, or once the payment is received. The wording stays in
  the menu (`brand/whatsapp/flow.json`); nothing is copied into the site. When no offer is made (online payment off,
  an online consultation, a repeat booking), the thank-you comes straight after the booking, as before.
- **The link.** `<BRAND_SITE_URL>/book-consultation#pay=<appointmentId>.<token>`. The token is an HMAC of the
  appointment id (key derived from the web chat secret), so nothing is stored for it and the reminder rebuilds the same
  link. It sits after `#`, so it never reaches a server log. The booking page reads it in its first effect and removes it
  from the address before analytics records the page view: keep `<SiteAnalytics />` after the page in
  `apps/storefront/src/app/layout.tsx`, or the token lands in PostHog.
- **Opening it.** `POST /v1/consultation/link` (`Cache-Control: no-store`): 404 for a wrong token or a booking that did
  not come from the chat or WhatsApp; 410 `expired` once the preferred date is past (India time) unless it is paid. The
  page then says "This payment link has expired" and shows the empty form. A paid booking's link never expires, so it
  answers only name, centre, date and amount (no phone, email or concern). Every answer also carries `thanks`, the
  text of the saving step's messages, read from the current menu (none for a booking saved before 20 Dec, or when the
  step is no longer in the menu). Any other failure (API down, a timeout after
  15 s, a rate limit) keeps the link: "We couldn't load your booking just now. Try again", and anything the patient
  submits meanwhile still goes to that booking, never a second one.
- **The page.** The form is filled from the booking. The phone is read-only for a WhatsApp booking whose number is an
  Indian mobile (WhatsApp proved it); a phone typed into the website chat stays editable. A centre the page does not
  list ("Hesarghatta") is added as an option. With online payment on and the details complete, the Razorpay window
  opens at once. A paid booking shows the "paid" screen; a refunded one says "please book again". Once the booking is
  paid or booked to pay at the clinic, the done screen shows the menu's thank-you under the details, and then does
  not go back to the home page by itself (the patient has text to read).
- **The first order.** `pay` with the link's id and token and no earlier payment row: the API makes the Razorpay order,
  then, in one transaction under the booking's row lock, updates the booking with the form's details (`pending`) and
  inserts the payment row with the token's hash. From then on the usual retry, verify, release and webhook paths apply.
  Answers: `{ status: 'paid' }` if already paid, 409 `refunded`, 409 `not_open` (no longer `offered` or `unpaid`), 502
  if the order fails, 404 and 410 as above.
- **Pay at centre.** On the website (the chat card, or "Book now" on the page opened from a link):
  `POST /v1/consultation/link/clinic` (the page sends the form's details too) marks the booking `unpaid`, sends
  "booking received" once and answers `result: 'marked' | 'already' | 'paid'`; the chat then says "is booked, please
  pay ₹500 at the centre", or "Your payment is already received" for `paid`. On WhatsApp the button is handled by the
  bot (`process.ts`): it marks the booking `unpaid` and replies itself ("is booked … please pay ₹500 at the centre", or
  the already-paid line); **no "booking received" template is sent for a WhatsApp tap**. The first tap that books it
  (`marked`) is followed by the menu's thank-you. Tapping again, after paying or on a refunded booking changes nothing
  and sends nothing new.
- **Website chat.** An offer card in place of the usual end buttons (see `CHATBOT.md`); the thank-you comes with it
  as `offer.thanks` and shows after Pay at centre. No reminder: the visitor has no open conversation to write to.
- **WhatsApp.** Right after the last answer, two messages: a link button "Pay ₹400 now" whose text carries the booking
  (concern · centre, date) and, when the fees differ, "Save ₹100: pay ₹400 online instead of ₹500 at the centre"; then
  "Prefer to pay at the centre?" with one "Pay at centre" reply button (id `__clinic:<appointmentId>`). A message
  carries one link button at most and reply buttons cannot open links, hence two messages. The tap is handled before
  the menu runner and before human mode.
- **How did you hear about us?** Neither WhatsApp nor the website chat asks it before a consultation booking any more
  (`askAfterBooking` on `consult_heard`, see `brand/whatsapp/README.md`). It is the last message once the booking is
  confirmed, after the thank-you, as one optional tap: on WhatsApp after Pay at centre, once the payment is received
  (with the thank-you, same window rules) or straight away when no payment is offered, the answer saved from the tap;
  never in the website chat (it ignores `ask` in the chat answer); and on the booking page's success screen for every booking whose source is not known yet (`heard: true` in the link answer).
  The offer state records the question in `_consultation.ask`. `POST /v1/consultation/heard`
  `{ appointmentId, token, heard }` keeps the first answer in `heard_from` (only while it is empty). The token is the
  booking's link token (chat bookings, and now also returned by `book` as `{ ok, appointmentId, token }`) or its
  payment token (`pay`). Same rate limit as the link routes.
- **WhatsApp thank-you after a confirmation elsewhere.** When a WhatsApp booking is paid online, or booked to pay at
  the clinic on the page its link opens, `notifyConsultation` sends its template and then queues the menu's thank-you
  in the customer's chat (`apps/api/src/lib/consultation-thanks.ts`), once per booking (`thanked: true`, shared with
  the tap above). Same rules as the reminder: only while the bot is on, within 23 hours of the customer's last
  message, never while a person has the chat, never to a phone that sent STOP or whose opt-out cannot be checked. It
  locks the chat row, then the booking, and only queues the messages.
- **The reminder.** `apps/api/src/jobs/consultation-pay-reminders.ts`, every 5 minutes: a WhatsApp booking still
  `offered`, made 2 to 22 hours ago, whose sender wrote within the last 23 hours (WhatsApp allows free-form messages for
  24 hours after the customer's last one), gets "Just a reminder: your appointment … is not confirmed yet." and the same
  two messages, once (`reminded: true`). Only between 8 am and 8 pm India time (a late-evening booking is reminded the
  next morning), and only while the booking's date has not passed. Never while a person has the chat (human mode), and
  never to a phone that sent STOP, whose opt-out cannot be checked or that has no phone to check. It locks the
  customer's chat row first, then the booking, and only queues the messages; the bot job sends them every 5 seconds.
- **Two things to know before launch.** `BRAND_SITE_URL` on the API points at the staging storefront today: set it to
  the live site, or every link opens staging. Render's free plan sleeps after 15 minutes without traffic and the job
  does not run while it sleeps, so reminders come late or not at all until the API is on a paid plan.

Amounts always come from the fees row, in paise; no rupee amount is written in code or copy.

## Hook lines in engine files

Line numbers are current as of this file and point at the statement (a marker comment may sit on the line above).
Re-find them with `grep -rn "see CONSULTATION.md" apps packages`.

| File:line | What the hook does |
|---|---|
| `packages/db/src/schema.ts:1182` | `export * from './schema-consultation';` (marker comment on 1181) |
| `packages/db/src/apply-sql.ts:17` | `'06_consultation.sql'` added to `FILES` |
| `packages/db/migrations/meta/_journal.json:104` | journal entry idx 14, tag `0014_consultation` (JSON has no comment) |
| `packages/core/src/feature-flags.ts:58` | the `consultation_payments` flag (lines 58-63; marker comment on 57) |
| `apps/api/src/index.ts:24` | import of `consultationRoutes` |
| `apps/api/src/index.ts:211` | `await app.register(consultationRoutes);` |
| `apps/api/src/routes/webhooks.ts:9` | import of `confirmConsultationPayment`, `markConsultationPaymentFailed`, `markConsultationRefunded` |
| `apps/api/src/routes/webhooks.ts:191` | `payment.captured` / `order.paid`, "no shop payment row" branch, after yoga's statement (lines 191-197; marker comment on 190): `confirmConsultationPayment(...)`, and a log line on `'mismatch'`. Its own statement, does not read yoga's result. A missing table answers `'missing'`; a real database error still fails the event so Razorpay retries |
| `apps/api/src/routes/webhooks.ts:210` | `payment.failed`: `markConsultationPaymentFailed(providerOrderId)` |
| `apps/api/src/routes/webhooks.ts:228` | `refund.processed`: `markConsultationRefunded(<refund entity payment_id>, <refund entity amount>, req.log)` |
| `apps/api/src/jobs/index.ts:8` | import of `startConsultationPayReminders` (chat payment reminder) |
| `apps/api/src/jobs/index.ts:23` | `startConsultationPayReminders(log);` at the end of `startJobs` |
| `apps/api/src/jobs/reconcile-payments.ts:26` | import of `consultationPaymentsForReconcile` |
| `apps/api/src/jobs/reconcile-payments.ts:101` | `paymentRows.push(...(await consultationPaymentsForReconcile(...)))` after yoga's |
| `apps/api/src/routes/admin.ts:56` | import of `consultationAdminRoutes` |
| `apps/api/src/routes/admin.ts:434` | `await app.register(consultationAdminRoutes);` |
| `apps/api/src/routes/admin-reports.ts:309` | in the dashboard summary's appointments block: the fifth query of its `Promise.all`, counts of this period's bookings by `answers._consultation.payment` (lines 309-318; marker comment on 307-308), its empty fallback is the fifth `[]` on the `: [[], [], [], [], []]` line |
| `apps/api/src/routes/admin-reports.ts:328` | `const ac = consultationRows[0] ?? {};` (marker at the end of the line) |
| `apps/api/src/routes/admin-reports.ts:418` | `consultation: { paid, payAtClinic, notCompleted, refunded }` inside `appointments` in the response (lines 418-423; marker comment on 417) |
| `apps/admin/src/pages/Reconciliation.tsx:78-89` | a row whose order label starts `CONSULT-` shows the label and no order link (marker comment on 77; lines 79 and 87-88 are the fragment wrapping yoga's block and carry no marker of their own; yoga's lines unchanged) |
| `apps/admin/src/pages/Appointments.tsx:5` | import of `ConsultationBadge` |
| `apps/admin/src/pages/Appointments.tsx:196` | `<ConsultationBadge />` in the detail panel title (marker comment on 195) |
| `apps/admin/src/pages/Appointments.tsx:514` | `<ConsultationBadge />` in the list row's status cell (marker comment on 513) |
| `apps/admin/src/pages/Settings.tsx:10` | import of `ConsultationFees` |
| `apps/admin/src/pages/Settings.tsx:158` | `<ConsultationFees canEdit={canEdit} />` after the reminders card (marker comment on 157) |
| `apps/admin/src/pages/Dashboard.tsx:5` | import of `ConsultationFeeMix` |
| `apps/admin/src/pages/Dashboard.tsx:931` | `<ConsultationFeeMix appointments={a} />` under the appointment outcomes in the dashboard's Appointments section (marker comment on 930) |
| `packages/storefront-kit/src/index.ts:12` | `export * from './consultation';` after yoga's line |
| `packages/storefront-kit/src/api.ts:14` | import of `createConsultationApi` |
| `packages/storefront-kit/src/api.ts:430` | `consultation: createConsultationApi(request),` in `createStoreApi`'s return (`storeApi.consultation`) |

## Module files

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql` (+ `meta/0014_snapshot.json`), `packages/db/sql/06_consultation.sql` |
| API lib | `apps/api/src/lib/consultation.ts` (input, token, state rules), `consultation-notify.ts`, `emails/consultation-received.ts`, `consultation-payments.ts`, `consultation-razorpay.ts`, `consultation-offer.ts` (chat payment: link token, offer and reminder rules, WhatsApp texts), `consultation-link.ts` (chat payment: database side), `consultation-thanks.ts` (the menu's thank-you on WhatsApp once a chat booking is confirmed) |
| API routes | `apps/api/src/routes/consultation.ts`, `routes/admin-consultation.ts` |
| API job | `apps/api/src/jobs/consultation-pay-reminders.ts` |
| API tests | `apps/api/src/consultation.test.ts`, `consultation-payments.test.ts`, `consultation-offer.test.ts` |
| Chat and WhatsApp (Keva-only bot code, see `CHATBOT.md`) | the save action's `payment` in `lib/whatsapp-bot/{flow,runner,web}.ts`, the offer and the "Pay at centre" tap in `lib/whatsapp-bot/process.ts`, the offer in `routes/chat.ts`; storefront `src/lib/chatbot.ts` and `src/components/chat/chat-step.tsx` (`PayOffer`) |
| Kit | `packages/storefront-kit/src/consultation.ts` (`createConsultationApi`, `ConsultationInput`, `ConsultationConfig`, `PayResult`) |
| Admin | `apps/admin/src/lib/consultation-api.ts`, `pages/consultation/ConsultationBadge.tsx`, `pages/consultation/ConsultationFees.tsx`, `pages/consultation/ConsultationFeeMix.tsx` |
| Storefront (client code, not engine) | `apps/storefront/src/app/book-consultation/page.tsx`, `src/components/consultation/{consultation-form,fee-box,booking-done,book-consultation-card}.tsx`, `src/lib/consultation.ts` (+ `consultation.test.ts`) |
| Content | `apps/storefront/src/content/consultation.ts`, `bookingHref` in `src/content/site.ts`, the sitemap entry |
| WhatsApp templates | `brand/whatsapp/templates.json`: `consultation_booking_received`, `consultation_payment_received` |

The WhatsApp template wording ("Namaste {{1}}, we have received your booking…") differs from the two texts in the
design's Messages table on purpose: those texts are the email's (`bookingReceivedText` / `paymentReceivedText`), and the
templates are worded for Meta's approval. Do not "fix" one to match the other; a template change needs a new approval.
| Docs | this file, `docs/feature-flags.md`, `docs/plans/2026-12-19-consultation-booking.md` and `-plan.md`, `docs/superpowers/specs/2026-12-20-chat-booking-payment-design.md` and `docs/superpowers/plans/2026-12-20-chat-booking-payment.md` |

## What changed for visitors

- The enquiry popup is gone.
- 36 triggers that opened it now go to `/book-consultation` (some with `?from=...` to say where they came from).
- Links that went to WhatsApp are unchanged.
- The yoga "contact us" link after enrolment was left alone (yoga is out of scope); with the popup gone it opens WhatsApp.

## Operator rules

- **"Payment not chosen"** on a booking from the website chat or WhatsApp: the patient has tapped neither Pay now nor
  Pay at centre. Treat it as a booking request and call to confirm, as before. Nothing has gone to them yet beyond
  the payment buttons: the menu's thank-you waits for their choice. "Payment received" goes when they pay; "booking received" goes when a website-chat patient chooses Pay at
  centre (a WhatsApp patient gets the bot's own reply instead, no template).
- **"Pay at clinic"**: the patient chose to pay at the centre (or "Book without paying" on the page). Collect the clinic
  fee at the visit.
- **"Payment not completed"** on a booking: the patient opened payment and did not finish. Staff call them. If
  Razorpay shows a captured payment for it, the webhook did not arrive or failed: replay the event from Razorpay
  Dashboard, Webhooks (there is no admin action for it). Reconciliation also lists it as `CONSULT-<id>` with
  "Payment status differs".
- **A second payment for one booking** (two orders both paid, see "How a payment flows" step 5) is logged as
  "second payment for a booking already paid" and needs a manual refund in the Razorpay dashboard. It shows in Admin,
  Reconciliation as "Payment status differs" on the unconfirmed `CONSULT-` row.
- **Refunds** are made in the Razorpay dashboard. A full refund turns the badge to "Refunded ₹X"; a partial refund
  leaves it "Paid" (logged). Every consultation refund shows in Admin, Reconciliation as "Refund not in store",
  because consultation refunds have no row in the shop's `refunds` table. That line is expected.
- **Messages are sent at most once.** A failed send is not retried. The two messages are not listed in the
  appointment's notification log in the admin, so staff cannot see there whether one went; only the API log has it.
- **Changing fees** (Admin, Settings, managers only) takes effect for new orders only; an order already made keeps its
  amount. The online fee must be at least ₹1 and no fee more than ₹1,00,000.

## Razorpay prerequisites

- Keys on the API host: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (test keys on staging,
  live keys on production).
- The Razorpay webhook (to the API's `/webhooks/razorpay`) subscribed to `payment.captured`, `order.paid`,
  `payment.failed` and `refund.processed`.
- Account payment capture set to **automatic**: orders are made without `payment_capture`, so capture follows the
  account setting (`apps/api/src/lib/razorpay.ts`). With manual capture, payments stay "authorized" and never confirm.

## Deploying

- **Deploy the API first, then the storefront.** The storefront change is not behind a switch: on an old API `config`
  is an unknown route (404), so every booking button lands on a WhatsApp-only page until the API is live.
- Apply migration 0014 and run `db:sql` (so `06_consultation.sql` turns on row-level security for the new table)
  before or with the API deploy; the API tolerates the table's absence (`release` and a retried `pay` answer 404).
- The storefront build needs `NEXT_PUBLIC_BOOKINGS_ENABLED=true` and `NEXT_PUBLIC_API_URL` (see Switches).

## Go-live checks

In order. Nothing below has been done yet; it needs a database, test keys and a browser.

Before or with the merge:
1. Deploy the API first, then the storefront.
2. Confirm the storefront build has `NEXT_PUBLIC_BOOKINGS_ENABLED=true` and the API address; open the page on a phone
   at 360 px, keyboard only on desktop; check the speciality and disease pages for the two stacked buttons.

Before `appointments` is on (or, if it is already on, straight after the deploy):
3. Apply migration 0014, then `db:sql` at once (row-level security for the new table comes only from the SQL file).
   Confirm the `consultation_payments` flag row is off and the `consultation` settings row exists.
4. With `appointments` off: the page offers WhatsApp and the message carries name, phone, clinic, date only.
5. Turn `appointments` on. One "Book now" with an email: row appears in Admin, Appointments with the visit type;
   the email arrives; the API log line has an id and no phone or concern. One with the honeypot
   filled (nothing saved). Six in a minute (the sixth is refused).
6. Check what WhatsApp sender the production API is configured with and whether `WHATSAPP_TEST_RECIPIENTS` is set:
   every booking now attempts a template send.

Before `consultation_payments` is on in production:
7. Confirm the Razorpay prerequisites above on the staging account (test keys, webhook events, automatic capture).
8. On a **staging database with Razorpay test keys**, turn `consultation_payments` on there and run the payment checks:
   pay and verify; pay and close the tab (webhook only); replay the webhook (no second message); dismiss then "Try
   again" (same order); dismiss then "Book without paying", then pay late (ends paid, each message once); two tabs both
   paid (second logged, shows in reconciliation); change the fee while the page is open (the button shows the order's
   amount); a full refund (badge "Refunded") and a partial refund (stays "Paid", logged); a retry after a full refund
   (page asks to book again); a reconciliation run for the day.
9. Confirm the production Razorpay webhook has `payment.captured`, `order.paid`, `payment.failed`, `refund.processed`
   and that capture is automatic.
10. Set the real fees in Admin, Settings. Turn the flag on in production; make one real payment, check the badge,
    refund it in full and check the badge turns "Refunded".

Before the WhatsApp messages can be relied on:
11. The WhatsApp account question is settled (the live number is on Wati; the Cloud API token for the real account
    was still pending).
12. Both templates approved in `en_US` on that account, with exactly 3 and 4 body variables.
13. One booking and one payment to a real handset; one to an opted-out number (no send). Remember a failed send is
    never retried and is not shown in the admin.

Before chat payment offers are relied on (20 Dec 2026):
14. Reload the WhatsApp menu, since the Consultation save now carries `payment`:
    `pnpm --filter api whatsapp:flow /abs/path/brand/whatsapp/flow.json`.
15. Set `BRAND_SITE_URL` on the API to the live storefront.
16. On staging (test keys, `consultation_payments` on there), website chat: book a consultation; the card shows the
    saving and both buttons. Pay now opens the page filled in with the payment window open; pay; the badge turns
    "Paid" and "payment received" goes once. Again with Pay at centre: the chat confirms, the badge reads "Pay at
    clinic", "booking received" goes once. An Online consultation shows no card.
17. On WhatsApp, on an Android phone and an iPhone, inside WhatsApp's own browser: book, tap the link button; the page
    opens filled in with the phone read-only and the payment window open; pay by UPI and by card. Tap "Pay at centre"
    twice on another booking: the bot's confirmation each time, the badge "Pay at clinic", and no "booking received"
    template (WhatsApp taps never send one).
18. With the API awake (paid Render plan), leave a WhatsApp offer made during the day unanswered for 2 hours: one
    reminder arrives, none after. One made after 6 pm is reminded after 8 am the next day. Send STOP after booking:
    no reminder.
19. Open a link after its booking date: "This payment link has expired" and the empty form.

## Timed enquiry popup

Separate from booking: `components/enquiry/enquiry-popup.tsx` (mounted once in `app/layout.tsx`) opens a short
enquiry form by itself, once per browser session, 12 seconds after the visitor's first page (`ENQUIRY_DELAY_MS` in
`lib/enquiry-popup.ts`). It is for visitors who are not signed in. It waits while the visitor is typing, has the
chat or another dialog open, or is on a booking, checkout, cart, account, sign-in or order-tracking page, and it
needs `NEXT_PUBLIC_BOOKINGS_ENABLED`. The form (name, mobile, nearest clinic, what they want to ask, the contact
consent tick) is saved through `POST /v1/appointments` with `kind: "enquiry"`, so the admin lists it under
Enquiries and it never appears in a customer's "Your appointments". A page button can also open it with its message
filled in (`EnquiryButton`, for example "Enquire now" on the insurance page); booking buttons are separate (below).

The mobile number takes a country code (26 Dec 2026): India to start with, others from the list in
`lib/country-phone.ts`, which the booking form shares. The API keeps a number only with 11 to 15 digits including
the code and reads a bare 10 digits as Indian, so a country whose whole number is 10 digits (Singapore) is not
offered until the engine's `lib/phone.ts` handles it.

## Booking side panel (26 Dec 2026)

On screens 640px and wider, a plain click on any link to `/book-consultation` opens the booking form in a panel from
the right instead (`components/consultation/booking-panel.tsx`, mounted once in `app/layout.tsx`). It catches the
click itself, so no "Book" link needs changing. Phones, new-tab clicks and the chat's payment links (`#pay=`) still go
to the page, which stays as it was.

- Three bands: a dark header (title, three facts), the fields, and a footer fixed at the bottom with the consents,
  the Razorpay line and the buttons.
- It is the same form component as the page (`ConsultationForm` with its `panel` prop), so fees, payment and the
  confirmation behave the same. The confirmation closes the panel after its countdown instead of going home.
- Razorpay's checkout opens over the panel. While it is open the panel stops trapping focus and cannot be closed.
- The browser's Back button closes the panel. Every opening starts with an empty form.
