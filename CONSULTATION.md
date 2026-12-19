# Consultation booking (Keva-owned)

A `/book-consultation` page that takes a full booking request, optionally takes the online fee through Razorpay,
tells the patient by email and WhatsApp, and replaces the enquiry popup. Built in this repo, not in the commerce
engine. Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise
read-only here. This file lists exactly what the module adds there, so the hooks can be re-applied after an engine
merge conflict. Every hook line carries the marker `// consultation (client module, see CONSULTATION.md)`
(or the SQL/JSON equivalent where comments are not possible).

Design: `docs/plans/2026-12-19-consultation-booking.md`.
Status: in progress on branch `feature/consultation-booking`, local and unpushed. Nothing has been run against a
real database, Razorpay, Resend or WhatsApp.

## What it is

- A booking is a row in the existing `appointments` table. Module state lives under `answers._consultation`.
- `consultation_payments` holds the Razorpay order for a booking. Amounts are integer paise.
- Fees are read on the server from the `settings` row `consultation` (`clinicFee` 50000, `onlineFee` 40000 seeded).
  No request field carries an amount.

## Switches

| Switch | Where | Effect |
|---|---|---|
| `appointments` | `feature_flags` table (existing) | Gates the whole module. Off: the consultation routes are refused. |
| `consultation_payments` | `feature_flags` table | Off (default): `pay` is refused and `config` shows no fees. `verify` needs only `appointments`. |

Flags are flipped only by the developer, in the database (`docs/feature-flags.md`).

## Hook lines in engine files

| File | Hook |
|---|---|
| `packages/db/src/schema.ts` | `export * from './schema-consultation';` at the end |
| `packages/db/src/apply-sql.ts` | `'06_consultation.sql'` in `FILES` |
| `packages/db/migrations/meta/_journal.json` | entry idx 14, tag `0014_consultation` |
| `packages/core/src/feature-flags.ts` | the `consultation_payments` entry |
| `apps/api/src/index.ts` | `import { consultationRoutes } from './routes/consultation';` and `await app.register(consultationRoutes);` |
| `apps/api/src/routes/webhooks.ts` | the import of `confirmConsultationPayment`, `markConsultationPaymentFailed`, `markConsultationRefunded` |
| `apps/api/src/routes/webhooks.ts` | `payment.captured` / `order.paid`, "no shop payment row" branch, after yoga's statement: `const consult = await confirmConsultationPayment(...)`; `if (consult === 'mismatch') req.log.error(...)`. Its own statement, does not read yoga's result. A missing table answers `'missing'`; a real database error still fails the event so Razorpay retries |
| `apps/api/src/routes/webhooks.ts` | `payment.failed`: `await markConsultationPaymentFailed(providerOrderId).catch(...)` |
| `apps/api/src/routes/webhooks.ts` | refund branch: `if (event === 'refund.processed') await markConsultationRefunded(<refund entity payment_id>).catch(...)` |
| `apps/api/src/jobs/reconcile-payments.ts` | the import of `consultationPaymentsForReconcile`, and `paymentRows.push(...(await consultationPaymentsForReconcile(start, end, gatewayOrderIds)));` after yoga's |
| `apps/admin/src/pages/Reconciliation.tsx` | a row whose order label starts `CONSULT-` shows the label and no order link (wraps yoga's block in a fragment; yoga's lines unchanged) |
| `apps/api/src/routes/admin.ts` | `import { consultationAdminRoutes } from './admin-consultation';` and `await app.register(consultationAdminRoutes);` |
| `apps/admin/src/pages/Appointments.tsx` | the `ConsultationBadge` import, and `<ConsultationBadge answers={...} />` in the list row's status cell and in the detail panel title |
| `apps/admin/src/pages/Settings.tsx` | the `ConsultationFees` import and `<ConsultationFees canEdit={canEdit} />` after the reminders card |
| `packages/storefront-kit/src/index.ts` | `export * from './consultation';` after yoga's line |
| `packages/storefront-kit/src/api.ts` | `import { createConsultationApi } from './consultation';` and `consultation: createConsultationApi(request),` in `createStoreApi`'s return (as `storeApi.consultation`) |

Later tasks append their hook lines here.

## Module-only files

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql` (+ `meta/0014_snapshot.json`), `packages/db/sql/06_consultation.sql` |
| API | `apps/api/src/lib/consultation.ts`, `lib/consultation-notify.ts`, `lib/emails/consultation-received.ts`, `lib/consultation-payments.ts`, `lib/consultation-razorpay.ts`, `routes/consultation.ts`, `routes/admin-consultation.ts` |
| API tests | `apps/api/src/consultation.test.ts`, `consultation-payments.test.ts` |
| Admin | `apps/admin/src/lib/consultation-api.ts`, `pages/consultation/ConsultationBadge.tsx`, `pages/consultation/ConsultationFees.tsx` |
| Kit | `packages/storefront-kit/src/consultation.ts` (`createConsultationApi`, `ConsultationInput`, `ConsultationConfig`, `PayResult`) |
| Storefront (client code, not engine) | `apps/storefront/src/app/book-consultation/page.tsx`, `src/components/consultation/{consultation-form,fee-box,booking-done}.tsx`, `src/content/consultation.ts`, `src/lib/consultation.ts` (+ `consultation.test.ts`); `bookingHref` in `src/content/site.ts`; the sitemap entry |

## Deploying

Apply migration 0014 before or with the API deploy; the API tolerates its absence. Then run `db:sql` so
`06_consultation.sql` turns on row-level security for the new table.
