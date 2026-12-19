# Consultation booking (Keva-owned)

A `/book-consultation` page that takes a full booking request, optionally takes the online fee through Razorpay,
tells the patient by email and WhatsApp, and replaces the enquiry popup. Built in this repo, not in the commerce
engine. Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise
read-only here. This file lists exactly what the module adds there, so the hooks can be re-applied after an engine
merge conflict. Every hook line carries the marker `// consultation (client module, see CONSULTATION.md)`
(or the SQL/JSON equivalent where comments are not possible).

Design: `docs/plans/2026-12-19-consultation-booking.md`. Plan: `docs/plans/2026-12-19-consultation-booking-plan.md`.
Status: built on branch `feature/consultation-booking`. Nothing has been run against a real database, Razorpay,
Resend or WhatsApp; the live checks are listed at the end of this file.

The module has nothing to do with yoga: it imports nothing from any yoga file and depends on none. It only sits
beside yoga's hook lines in a few shared files.

## What it is

- A booking is a row in the existing `appointments` table. Module state lives under `answers._consultation`
  (payment state, and which messages were sent).
- `consultation_payments` holds the Razorpay order for a booking: one row per order, `captured_at` set when the
  payment is confirmed. Amounts are integer paise. Status is `created`, `captured`, `failed` or `refunded`.
- Fees are read on the server from the `settings` row `consultation`: `{ clinicFee, onlineFee }` in paise
  (50000 and 40000 seeded). No request field carries an amount. Managers edit them in Admin, Settings.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `appointments` | `feature_flags` table (existing) | Gates the whole module. Off: every consultation route answers 404. |
| `consultation_payments` | `feature_flags` table | Off (default): `pay` answers 404 and `config` shows no fees. `verify` and `release` need only `appointments`, so money already taken still confirms. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`).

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
   A retry reuses the order, or confirms an earlier payment, and never makes a second booking.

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

Admin: `GET` and `PUT /v1/admin/consultation/fees` (permissions `settings.read` and `settings.manage`).

## Hook lines in engine files

Line numbers are current as of this file. Re-find them with `grep -rn "see CONSULTATION.md" apps packages`.

| File:line | What the hook does |
|---|---|
| `packages/db/src/schema.ts:1182` | `export * from './schema-consultation';` (marker comment on 1181) |
| `packages/db/src/apply-sql.ts:17` | `'06_consultation.sql'` added to `FILES` |
| `packages/db/migrations/meta/_journal.json:104` | journal entry idx 14, tag `0014_consultation` (JSON has no comment) |
| `packages/core/src/feature-flags.ts:57` | the `consultation_payments` flag (lines 57-63) |
| `apps/api/src/index.ts:24` | import of `consultationRoutes` |
| `apps/api/src/index.ts:211` | `await app.register(consultationRoutes);` |
| `apps/api/src/routes/webhooks.ts:9` | import of `confirmConsultationPayment`, `markConsultationPaymentFailed`, `markConsultationRefunded` |
| `apps/api/src/routes/webhooks.ts:190` | `payment.captured` / `order.paid`, "no shop payment row" branch, after yoga's statement (lines 190-197): `confirmConsultationPayment(...)`, and a log line on `'mismatch'`. Its own statement, does not read yoga's result. A missing table answers `'missing'`; a real database error still fails the event so Razorpay retries |
| `apps/api/src/routes/webhooks.ts:210` | `payment.failed`: `markConsultationPaymentFailed(providerOrderId)` |
| `apps/api/src/routes/webhooks.ts:228` | `refund.processed`: `markConsultationRefunded(<refund entity payment_id>)` |
| `apps/api/src/jobs/reconcile-payments.ts:26` | import of `consultationPaymentsForReconcile` |
| `apps/api/src/jobs/reconcile-payments.ts:101` | `paymentRows.push(...(await consultationPaymentsForReconcile(...)))` after yoga's |
| `apps/api/src/routes/admin.ts:56` | import of `consultationAdminRoutes` |
| `apps/api/src/routes/admin.ts:434` | `await app.register(consultationAdminRoutes);` |
| `apps/admin/src/pages/Reconciliation.tsx:77-89` | a row whose order label starts `CONSULT-` shows the label and no order link (wraps yoga's block in a fragment; yoga's lines unchanged) |
| `apps/admin/src/pages/Appointments.tsx:5` | import of `ConsultationBadge` |
| `apps/admin/src/pages/Appointments.tsx:195` | `<ConsultationBadge />` in the detail panel title |
| `apps/admin/src/pages/Appointments.tsx:513` | `<ConsultationBadge />` in the list row's status cell |
| `apps/admin/src/pages/Settings.tsx:10` | import of `ConsultationFees` |
| `apps/admin/src/pages/Settings.tsx:157` | `<ConsultationFees canEdit={canEdit} />` after the reminders card |
| `packages/storefront-kit/src/index.ts:12` | `export * from './consultation';` after yoga's line |
| `packages/storefront-kit/src/api.ts:14` | import of `createConsultationApi` |
| `packages/storefront-kit/src/api.ts:430` | `consultation: createConsultationApi(request),` in `createStoreApi`'s return (`storeApi.consultation`) |

## Module files

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql` (+ `meta/0014_snapshot.json`), `packages/db/sql/06_consultation.sql` |
| API lib | `apps/api/src/lib/consultation.ts` (input, token, state rules), `consultation-notify.ts`, `emails/consultation-received.ts`, `consultation-payments.ts`, `consultation-razorpay.ts` |
| API routes | `apps/api/src/routes/consultation.ts`, `routes/admin-consultation.ts` |
| API tests | `apps/api/src/consultation.test.ts`, `consultation-payments.test.ts` |
| Kit | `packages/storefront-kit/src/consultation.ts` (`createConsultationApi`, `ConsultationInput`, `ConsultationConfig`, `PayResult`) |
| Admin | `apps/admin/src/lib/consultation-api.ts`, `pages/consultation/ConsultationBadge.tsx`, `pages/consultation/ConsultationFees.tsx` |
| Storefront (client code, not engine) | `apps/storefront/src/app/book-consultation/page.tsx`, `src/components/consultation/{consultation-form,fee-box,booking-done,book-consultation-card}.tsx`, `src/lib/consultation.ts` (+ `consultation.test.ts`) |
| Content | `apps/storefront/src/content/consultation.ts`, `bookingHref` in `src/content/site.ts`, the sitemap entry |
| WhatsApp templates | `brand/whatsapp/templates.json`: `consultation_booking_received`, `consultation_payment_received` |
| Docs | this file, `docs/feature-flags.md`, `docs/plans/2026-12-19-consultation-booking.md` and `-plan.md` |

## What changed for visitors

- The enquiry popup is gone.
- 36 triggers that opened it now go to `/book-consultation` (some with `?from=...` to say where they came from).
- Links that went to WhatsApp are unchanged.
- The yoga "contact us" link after enrolment was left alone (yoga is out of scope); with the popup gone it opens WhatsApp.

## Operator rules

- **"Payment not completed"** on a booking: the patient opened payment and did not finish. Staff call them. If
  Razorpay shows a captured payment for it, wait for the webhook retries, or check Reconciliation, where it
  appears as `CONSULT-<id>`.
- **A second payment for one booking** (two tabs both paid) is logged as a mismatch and needs a manual refund.
- **Refunds** are made in the Razorpay dashboard. A partial refund also marks the row `refunded`; the booking
  stays "Paid".
- **Messages are sent at most once.** A failed send is not retried.
- **Changing fees** (Admin, Settings, managers only) takes effect for new orders only; an order already made keeps its amount.

## Deploying

Apply migration 0014 and run `db:sql` (so `06_consultation.sql` turns on row-level security for the new table)
before or with the API deploy; the API tolerates the table's absence.

## Go-live order

1. Apply migration 0014 and `db:sql`.
2. Turn on `appointments`. Confirm a booking email arrives.
3. Submit the two WhatsApp templates and wait for approval on the real account.
4. Set the real fees in Admin, Settings.
5. Run one Razorpay test payment, including: tab closed (webhook only), webhook replay, a refund, and a reconciliation run.
6. Turn on `consultation_payments`.

## Live checks still pending

Nothing below has been done; it needs a database and test keys.

- Migration and RLS file applied.
- Each route against the database.
- A Razorpay test payment, tab-closed (webhook only), replay, refund and a reconciliation run.
- One email and one WhatsApp send.
- The page in a browser at 360 px, with keyboard only.
