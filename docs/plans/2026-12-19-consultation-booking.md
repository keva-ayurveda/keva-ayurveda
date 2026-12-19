# Book your consultation page, with optional online payment

Status: design approved 19 Dec 2026; built on branch `feature/consultation-booking`, live checks pending (see `CONSULTATION.md`). Plan: `2026-12-19-consultation-booking-plan.md`. Branch `feature/consultation-booking` (from `main` at ad661a3).
Plan references: Keva Platform Plan BKG-05 (consultation form), DEC-21 (a date request the front desk
confirms), proposal 2.4 and 2.5 (booking emails), DEC-15 (consultation pricing, not yet decided by Keva).

## Why

Today every "Make an appointment" button opens a small popup with a five-field enquiry form, and the same
form sits inside some hero banners. Keva wants one proper page that collects everything the front desk needs,
lets a patient pay the consultation fee online at a lower price, and tells the patient at once that the
request arrived.

## Goals

1. One page, `/book-consultation`, that takes a full booking request.
2. Two ways to finish: **Book now** (no payment, as today) and **Pay online** (lower fee, Keva's Razorpay).
3. Every appointment button on the site goes to this page.
4. The patient gets a message by email (if given) and WhatsApp as soon as the booking or the payment succeeds.
5. Staff see in Admin → Appointments whether a booking is paid, and how much.

## Non-goals

- Time slots, doctor choice or calendar availability. The date is a preference; the front desk confirms.
- A refund button in the admin. Staff refund in the Razorpay dashboard; the admin shows the result.
- GST invoice or receipt PDF.
- Changing the website chat or the WhatsApp bot. They keep their own conversation.
- Sign-in. Booking and paying work for a guest.

## Anti-goals (these would make it a failure even if it works)

- A patient pays and staff cannot see it, or pays twice for one booking.
- The amount charged ever comes from the browser.
- A health concern appears in a URL, a log line, an analytics event, an email or a WhatsApp message.
- A booking is lost because payment, email or WhatsApp failed.

## Decided with the client

| Topic | Decision |
|---|---|
| Fee model | Discounted full fee: a clinic fee and a lower online fee. Placeholder amounts ₹500 and ₹400; Keva will change them later |
| Where fees live | Store settings, editable in Admin → Settings. Not in code |
| Date | Preferred date only |
| Email | Asked on the page, skippable |
| Fields | Everything the WhatsApp bot and website chat ask today (table below) |
| Messages | Two kinds: booking received, and payment received. Email and WhatsApp |
| Payment build | Its own payments record linked to the appointment (approach 1 below) |

## Approaches considered

1. **A payments record linked to the appointment (chosen).** The page saves the appointment, then takes
   payment through Razorpay. A `consultation_payments` row holds amount and status. Staff see "Paid ₹400" on
   the appointment, and the payment appears in reconciliation. Most work, but staff can trust what they see.
2. **Sell the consultation as a shop product.** Reuses checkout, but checkout asks for a delivery address and
   creates a shipping order. Wrong shape for a clinic visit.
3. **A Razorpay payment link.** Almost no code, but nothing in the admin says who paid.

## The page

URL `/book-consultation`. Indexable, in the sitemap, title "Book your consultation". Server-rendered shell,
client form. Follows `docs/design-system.md` and uses shadcn components already in the storefront.

| Field | Required | Stored in `appointments` |
|---|---|---|
| Name | Yes | `name` |
| Phone (10-digit Indian mobile, or with country code) | Yes | `phone` (normalised) |
| Email | No | `email` |
| New consultation or follow-up | Yes | `answers.visitType` |
| Health concern: the bot's list, plus "Other" | Yes | `topic` |
| Anything else we should know (free text, 500 max) | No | `answers.note` |
| Clinic: the list in `content/site.ts` `clinics`, plus Online | Yes | `location` |
| Preferred date (today to 90 days ahead, India time) | Yes | `preferred_date` |
| How did you hear about us | No | `heard_from` |
| Hidden honeypot | — | not stored |

The module has its own input parser; the existing `websiteAppointmentSchema` is strict and has no room for
the extra fields. Payment and message state is kept under `answers._consultation` (keys starting `_` are hidden from the
admin's plain answers list; the badge shows it instead).

Option lists come from one storefront content file. The API validates concern, clinic and heard-from against
length limits only, not against the lists, so a content change needs no API deploy.

Below the form, a fee box and two buttons:

- **Pay ₹400 now** (primary), with "₹500 at the clinic" struck through and "Save ₹100".
- **Book now, pay at the clinic** (secondary).

Amounts are read from the API. When the payments switch is off, or fees are not set, only "Book now" shows
and no fee box. When the booking switch is off or the API cannot be reached, the page offers the existing
pre-filled WhatsApp link, as the form does today, so no request is lost.

After success the page shows a confirmation state in place (no health data in the URL): what was booked,
where, the date, "paid ₹400" if paid, and "our assistant will contact you shortly".

### If the payment is not completed

The appointment is saved before the payment window opens, marked "payment not completed". If the patient
closes the window or the payment fails, the page offers **Try again** and **Book without paying**. Either way
the front desk already has the request.

## Redirect of every appointment button

- `ctaHref` (`content/site.ts`) is the WhatsApp URL and has about 61 uses. It stays as it is. A new constant
  `bookingHref = "/book-consultation"` is added beside it.
- **The rule (client decision, 19 Dec): what opens the enquiry form today goes to the page; what goes to
  WhatsApp today stays exactly as it is.** Today the form opens for any link whose `href` equals `ctaHref`
  and that is not marked `data-chat` (the click interceptor in `booking-popup.tsx`), and for direct
  `useBooking().open()` calls. Those, and only those, switch to `bookingHref` as normal internal links,
  without the `external` flag, so they work without JavaScript and crawlers see an internal link.
- Links that reach WhatsApp today (marked `data-chat`, a different WhatsApp URL, or rendered where the
  interceptor does not apply) are not touched. The builder checks each of the ~61 uses against today's
  behaviour, not its label, and lists every use and its outcome in the task report.
- The click interceptor and the popup markup in `booking-popup.tsx` are removed. `BookingProvider` and
  `useBooking` may stay as a thin shell if that keeps `whatsapp-fab.tsx` and `mobile-tab-bar.tsx` simple.
- Hero banner and in-page forms (`hero.tsx`, `hero-carousel.tsx`, `book-sheet.tsx`, and the `BookForm` uses
  in speciality, insurance and disease pages) become a "Book your consultation" button. `BookForm` is deleted
  once nothing uses it. The `appointmentFormOpened` analytics event fires on the page, with the placement
  passed as `?from=<placement>` (a page area name, never health data).

## API (client-owned module, same pattern as yoga: own files, marked hook lines in engine files)

New files only, plus hook lines marked `// consultation (client module, see CONSULTATION.md)`.

| Route | Does |
|---|---|
| `GET /v1/consultation/config` | `{ bookingEnabled, paymentEnabled, clinicFee, onlineFee }` in paise. Cached briefly |
| `POST /v1/consultation/book` | Validates, saves an `appointments` row (`source: 'website'`, `kind: 'appointment'`, `status: 'new'`), sends the "booking received" messages. Answers `{ ok: true }` only |
| `POST /v1/consultation/pay` | Validates, saves the appointment with `answers._consultation.payment = 'pending'`, creates a `consultation_payments` row and a Razorpay order for the **online fee read from settings**. Answers `{ orderId, amount, currency, keyId, token }` |
| `POST /v1/consultation/pay/verify` | Checks the Razorpay signature, order id, amount, currency and captured status, then confirms. Answers `{ ok: true }` |
| `POST /v1/consultation/pay/release` | "Book without paying": needs the `token` from `pay`; marks the appointment unpaid and sends the "booking received" messages once |

- `book` and `pay` are behind the existing `appointments` flag. `pay`, and the fee part of `config`, are also
  behind a new flag `consultation_payments` (off by default). `verify` needs only `appointments`, so money
  already taken always confirms.
- `token` is an unguessable value stored hashed on the payment row. It is what lets a guest finish or release
  their own booking, and nothing else.
- Rate limits as `POST /v1/appointments` (5 a minute per IP). Honeypot answered with a silent success.
- Confirmation is one function used by `verify` and the Razorpay webhook: lock the payment row, no-op if
  already captured, set `captured`, set `answers._consultation.payment = 'paid'`, then send the "payment received" messages
  after commit. A missing table (`42P01`) is treated as "not ours", as yoga does.
- Webhook: one hook line in the existing "no shop payment row" branch, after yoga's.
- Reconciliation: one hook line, mapped as `CONSULT-<short appointment id>`.
- The existing `POST /v1/appointments` stays for the website chat.
- `config` reads the `settings` row directly, as `lib/returns.ts` does; there is no public settings route.
- `pay` is safe to repeat: a `created` order under 15 minutes old with the same amount is reused, and before
  any new order Razorpay is asked for the old order's payments (`fetchOrderPayments` in
  `lib/yoga-razorpay.ts`); a captured one is confirmed instead of charging again. Same rule as yoga
  (`decidePriorOrder`, `reusableOrder`).
- In the webhook chain the consultation confirm runs only when yoga answers "not mine"; check
  `confirmYogaPayment`'s return values so the two modules never both claim an order.
- A `refund.processed` event for one of these orders sets `refunded`; otherwise reconciliation shows it.
- Each message kind is sent once per appointment: the send is keyed in `_notifications` and decided under the
  payment row lock, so "Book without paying" after a late payment confirmation does nothing.

### Table `consultation_payments`

`id`, `appointment_id` (FK, restrict), `provider_order_id` (unique), `provider_payment_id`, `amount`
(paise), `currency`, `status` (`created` | `captured` | `failed` | `refunded`), `token_hash`, `created_at`,
`updated_at`. RLS on, no policy (API only). New migration and a `sql/` file, same as yoga. A partial unique
index allows one `captured` row per appointment.

### Fees

Settings key `consultation`: `{ clinicFee, onlineFee }` in paise. Seeded 50000 and 40000. The API refuses to
create an order unless `0 < onlineFee <= clinicFee`. One flat pair for all clinics and doctors in this
version. The engine's `PATCH /v1/admin/settings` takes a fixed set of keys and silently drops others, so the
module has its own `GET` and `PUT /v1/admin/consultation/fees` (managers only, audited), as
`admin-whatsapp.ts` does for its settings key. Admin → Settings shows them in a small client-owned section.

## Messages

Sent after the database commit, never blocking the response, each attempt recorded in the appointment's
`answers._notifications` as the existing appointment messages are.

| Kind | Sent when | Text |
|---|---|---|
| Booking received | `book` succeeds, or "Book without paying" | "Your booking with Keva Ayurveda at {location} for {date} is received. Our assistant will contact you shortly." |
| Payment received | Payment confirmed | "We received your payment of ₹{amount}. Your booking with Keva Ayurveda at {location} for {date} is received. Our assistant will contact you shortly." |

- **Email** through the existing Resend sender, only when an email was given. No health concern in subject
  or body.
- **Email**: there is no appointment email today; add two under `lib/emails/` using `sendEmail`.
- **WhatsApp** through the existing `sendTemplate`, two new utility templates added to
  `brand/whatsapp/templates.json` (category, `bodyExamples`, `en_US`, as `appointment_confirmed`).
  `sendTemplate` checks only configuration and the number, so the new sender repeats the caller-side checks
  in `appointment-notify.ts`: `whatsappConfigured`, `isPhoneOptedOut`, `isAllowedRecipient` (test mode).
- The `_notifications` entry type gains the two new kinds.
- The existing "Confirm on WhatsApp" from the admin and the reminders are unchanged. The wording above says
  "received", not "confirmed", so it does not clash with that later message.

## Admin

- Appointments list and detail show a payment badge: Paid ₹400, Payment not completed, or nothing. One
  client-owned component and one hook line in `Appointments.tsx`.
- The detail also shows visit type, note and how they heard.
- Settings: the two fee fields.
- Reconciliation shows consultation payments with their label.

## What ships when

1. Page, redirect, "Book now", email message: behind the existing `appointments` flag. Can go live first.
2. "Pay online": after `consultation_payments` is switched on, which needs the migration applied and one
   Razorpay test payment, webhook replay and refund.
3. WhatsApp messages: after the two templates are approved by Meta on Keva's real account.

## Open items for Keva

- The real two fees, and whether they differ by clinic, doctor or online consultation.
- WhatsApp: the live number is managed by Wati, and the Cloud API token for the real account was still waiting
  on a second admin on 11 Dec. Until that is settled these two messages can only be sent from the test number.
- Refund rule when the clinic cannot offer the date, for the terms page.
- For an online consultation, "pay at the clinic" does not apply. Proposed: the secondary button reads
  "Book now, pay later" when Online is chosen.

## Calls made without asking (correct any of these)

- Fees are one flat pair for every clinic, doctor and online consultation.
- Paying online does not confirm the visit; both messages say "received" and the front desk still confirms.
- With Online chosen, the secondary button reads "Book now, pay later".
- An abandoned payment still leaves the request with the front desk.

## Left to the builder

Component structure, exact copy outside the two message texts, field order on small screens, test layout,
names of internal functions, and how the fee box looks, within the design system.

## Verification

- Unit tests: input parsing (including honeypot and date range), fee rule, confirm decision, token check,
  message text.
- `pnpm check` green.
- Browser: 360 px, keyboard only, focus and contrast; each button state; payment dismissed, failed, retried.
- Razorpay test mode: pay, verify, webhook only (tab closed), webhook replay, refund, reconciliation.
