# Consent (Keva-owned)

Consent recording is Keva's own module, not engine. It was decided on 24 Dec 2026, together with appointments (see
`APPOINTMENTS.md`). It touches engine folders, so every change is marked `consent (Keva-owned, see CONSENT.md)`. When
you merge the engine, keep these changes.

## What it does

- **Every consent decision is one row in `consents`**, and each row has its own code, for example `CNS-7K2P9QXM`.
  - Rows are only added, never edited.
  - The code uses no 0/O or 1/I/L, so it can be read out over the phone without being misheard.
- **Sources**:
  - `enquiry_form` and `consultation_form`: both tick boxes are recorded.
  - `checkout`: only the WhatsApp confirmations box is recorded; `contact` is null.
  - `whatsapp_stop` and `whatsapp_start`.
- **Bookings and orders keep the code** of the consent given with them, in `appointments.consent_code` and
  `orders.consent_code`.
- **The exact wording shown** is in `consent_wordings`, by version. A form consent stores the version, the browser,
  and a SHA-256 hash of the IP address (never the address itself).
- **WhatsApp STOP**: the number goes on `whatsapp_opt_outs` and a `whatsapp_stop` consent is recorded. Every WhatsApp
  sender already checks `isPhoneOptedOut` before sending (orders, appointment and consultation notices, thanks, payment
  reminders), so nothing more is sent to that number.
- **Consent again** lifts the STOP. Either of these counts:
  - the customer sends START (a `whatsapp_start` record), or
  - the customer submits a form or checkout with the confirmations box ticked. This is the customer's rule, decided
    24 Dec 2026.

  An unticked box does not lift it.
- **A consent that cannot be saved never loses a booking or order.** It is logged, and the row gets no code.
- **The admin** shows the consent's boxes, time, code and wording version:
  - in the appointment and enquiry panels;
  - on an order's WhatsApp updates card. That card now also shows a STOP sent from the phone.

## Files

| Where | What |
|---|---|
| `packages/db/src/schema-consent.ts` | `consents`, `consent_wordings`, `CONSENT_SOURCES` |
| `packages/db/src/schema.ts` | `consent_code` on `appointments` and `orders`; export |
| `packages/db/migrations/0017_consent.sql` | tables, columns, foreign keys, seed of wording `2026-12-24` |
| `packages/db/sql/08_consent.sql`, `src/apply-sql.ts` | RLS on, no access for anon/authenticated |
| `apps/api/src/lib/consent.ts` | codes, `recordConsent`, `recordFormConsent`, `recordWhatsappConsent`, `honourFormConsent`, `consentsByCode`, wording |
| `apps/api/src/routes/appointments.ts` | website enquiry / appointment form |
| `apps/api/src/routes/consultation.ts` (`withCustomer`), `lib/consultation.ts`, `lib/consultation-payments.ts`, `lib/consultation-offer.ts` | consultation bookings |
| `apps/api/src/routes/checkout.ts` | checkout's WhatsApp box |
| `apps/api/src/routes/webhooks.ts` | STOP / START |
| `apps/api/src/routes/admin-appointments.ts`, `routes/admin.ts` | consent in the admin responses |
| `apps/admin/src/pages/appointments/ConsentRows.tsx`, `components/OrderNotifications.tsx`, `lib/api.ts` | admin display |
| `apps/storefront/src/content/consent.ts` | the wording the forms show |
| `apps/api/src/consent.test.ts` | tests, including that the API, migration and storefront wording agree |

## Changing the wording

Never edit a version. To add one:

1. Add the version to `CONSENT_WORDING` and `CONSENT_VERSION` in `apps/api/src/lib/consent.ts`.
2. Insert the version's row into `consent_wordings` in a new migration.
3. Change the text in `apps/storefront/src/content/consent.ts`.

The test fails if these three disagree.

## Deploying

Migrations are run by hand. Apply them **before** the API with this code deploys: the API writes `consent_code`, and
inserting an order or booking fails while that column is missing.

```
pnpm db:migrate              # 0017_consent
pnpm --filter @store/db sql  # 08_consent.sql (RLS)
```

Bookings saved on 24 Dec 2026 before the table existed keep their consent in `answers._consent`. The admin still
reads it.
