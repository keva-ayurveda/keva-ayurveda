# Book Your Consultation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A `/book-consultation` page that takes a full booking request, optionally takes the online fee
through Razorpay, tells the patient by email and WhatsApp, and replaces the enquiry popup everywhere.

**Architecture:** A client-owned "consultation" module: its own files, plus minimal
hook lines in engine files marked `// consultation (client module, see CONSULTATION.md)`. Bookings are rows in
the existing `appointments` table; a new `consultation_payments` table holds payment state. The storefront
page talks to five new public routes; the Razorpay webhook and the reconciliation job each get one hook line.

**Tech Stack:** Fastify + zod + Drizzle (node:test), Vite React admin (TanStack Query), Next.js App Router
storefront (Tailwind, shadcn), `@store/storefront-kit`, Razorpay Checkout, Resend, WhatsApp Cloud API.

**Spec:** `docs/plans/2026-12-19-consultation-booking.md`. Read it before any task.

## Global Constraints

- Never connect to a database or the network: no `db:migrate`, `db:sql`, API server, Razorpay, Resend or
  WhatsApp call. `.env` points at Keva's hosted database. `pnpm db:generate` is allowed (it only diffs files).
- Never push, open a PR, merge, or touch `main`. Never commit `.env` or secrets.
- Engine folders (`apps/api`, `apps/admin`, `apps/mcp`, `packages/*`) take new consultation-only files and
  hook lines only. Every hook line carries the marker and is listed in `CONSULTATION.md`. No engine refactors.
- The amount charged is read from the `settings` row on the server. No request field carries an amount.
- Health data (concern, note, visit type) never appears in a URL, log line, analytics event, email or
  WhatsApp message. Phone numbers and message text are never logged.
- A failure of payment, email or WhatsApp never loses or fails a booking.
- Flags: `appointments` (existing) gates the whole module; `consultation_payments` (new, default off) gates
  `pay` and the fees in `config`. `verify` needs only `appointments`.
- Amounts are integer paise. Seed fees: `clinicFee` 50000, `onlineFee` 40000.
- Use `npx pnpm@9.15.9`; the lockfile must not change. Node 22.
- UI work follows `docs/design-system.md`, the `ui-ux-pro-max` skill's pre-delivery checklist, and shadcn
  components already in the storefront (add new ones with the shadcn CLI, not by hand).
- The module does not depend on yoga: no import from any `yoga*` file, and its webhook and reconciliation
  hook lines are their own statements that do not read yoga's result. Where the same small helper is needed
  (missing-table check, listing an order's payments at Razorpay), the module has its own copy.
- Module state on an appointment lives under `answers._consultation`:
  `{ payment: 'pending' | 'paid' | 'unpaid', amount?: number, sent: Array<'booking_received' | 'payment_received'> }`.
  (This refines the spec's `answers._payment` and `_notifications` wording: one module-owned key, so the
  engine's notification type is not edited.)

## Review Focus

1. **Retry after an unfinished payment:** a second `pay` for the same booking must reuse or confirm the earlier
   order, never charge twice. Test in Task 4 (`decidePay`).
2. **Tab closed after paying:** the webhook alone must mark the booking paid and send the payment message
   once; a later `verify` or webhook replay changes nothing. Test in Task 4 (`decideConfirm`).
3. **"Book without paying", then the payment lands late:** state ends `paid`, the booking message was sent
   once, the payment message is sent once. Test in Task 3 (`claimSend`) and Task 4.
4. **Fee changed in the admin while the page is open:** the order uses the fee at `pay` time and the page
   shows the amount from the `pay` response; an order made at the old fee still confirms at its own amount.
   Test in Task 4.
5. **Input edges:** phone as `98765 43210`, `+91…`, `0…`; a date of today just before and after midnight
   India time; day 91; an empty optional email; a filled honeypot. Test in Task 2.

## File Structure

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql` (+ snapshot), `packages/db/sql/06_consultation.sql` |
| API lib | `apps/api/src/lib/consultation.ts` (pure rules), `consultation-notify.ts`, `consultation-payments.ts`, `lib/emails/consultation-received.ts` |
| API routes | `apps/api/src/routes/consultation.ts`, `admin-consultation.ts` |
| API tests | `apps/api/src/consultation.test.ts`, `consultation-payments.test.ts` |
| Kit | `packages/storefront-kit/src/consultation.ts` |
| Admin | `apps/admin/src/pages/consultation/{ConsultationBadge,ConsultationFees}.tsx`, `apps/admin/src/lib/consultation-api.ts` |
| Storefront | `apps/storefront/src/app/book-consultation/page.tsx`, `src/components/consultation/*`, `src/content/consultation.ts`, `src/lib/consultation.ts` |
| Docs | `CONSULTATION.md`, `docs/feature-flags.md` |

---

### Task 1: Database, flag and module doc

**Files:**
- Create: `packages/db/src/schema-consultation.ts`, `packages/db/migrations/0014_consultation.sql`,
  `packages/db/sql/06_consultation.sql`, `CONSULTATION.md`
- Modify (hook lines): `packages/db/src/schema.ts` (re-export), `packages/db/src/apply-sql.ts` (`FILES`),
  `packages/db/migrations/meta/_journal.json` (idx 14), `packages/core/src/feature-flags.ts`
- Test: `packages/db` existing schema tests; `packages/core` flag tests

**Interfaces:**
- Produces: `schema.consultationPayments` with columns `id` uuid pk, `appointmentId` uuid not null FK
  `appointments.id` on delete restrict, `providerOrderId` text not null unique, `providerPaymentId` text,
  `amount` integer not null, `currency` text not null default `'INR'`, `status` text not null default
  `'created'` (`created | captured | failed | refunded`), `tokenHash` text not null, `createdAt`,
  `updatedAt`. Index on `appointmentId`. Partial unique index
  `consultation_payments_one_captured` on `(appointment_id) where status = 'captured'`.
- Produces: flag key `consultation_payments` (`defaultEnabled: false`, label "Consultation payments").
- Produces: settings key `consultation` seeded `{ "clinicFee": 50000, "onlineFee": 40000 }`.

- [ ] **Step 1:** Write `schema-consultation.ts` and the re-export hook line in `schema.ts`.
- [ ] **Step 2:** Run `npx pnpm@9.15.9 db:generate`; rename the generated file to `0014_consultation.sql`
  (and its journal tag). Append to it by hand: `insert into feature_flags (key, enabled) values
  ('consultation_payments', false) on conflict do nothing;` and the settings seed with
  `on conflict (key) do nothing`. Follow how an earlier migration seeds a flag row.
- [ ] **Step 3:** Run `db:generate` again. Expected: "nothing to migrate".
- [ ] **Step 4:** Write `06_consultation.sql`: return early if the table is missing , enable
  RLS, revoke all from `anon` and `authenticated`, no policy. Add it to `FILES` with the marker.
- [ ] **Step 5:** Add the flag entry with the marker. Run `npx pnpm@9.15.9 --filter @store/core test` and
  `--filter @store/db test`. Expected: pass.
- [ ] **Step 6:** Start `CONSULTATION.md` with: what the module is, switches, the hook-line table (file,
  line, hook), and "apply migration 0014 before or with the API deploy; the API tolerates its absence".
- [ ] **Step 7:** Commit `feat(consultation): payments table, flag, settings seed`.

### Task 2: Pure rules (`lib/consultation.ts`)

**Files:**
- Create: `apps/api/src/lib/consultation.ts`
- Test: `apps/api/src/consultation.test.ts`

**Interfaces:**
- Consumes: `normalizePhone` (`lib/phone.ts`), `istDate`, `WEBSITE_BOOKING_MAX_DAYS` (`lib/appointments.ts`).
- Produces:
  - `parseConsultation(body: unknown, now?: Date): { kind: 'ok'; data: ConsultationInput } | { kind: 'honeypot' } | { kind: 'invalid'; fields: string[] }`
  - `ConsultationInput = { name: string; phone: string; email?: string; visitType: 'new' | 'followup'; concern: string; note?: string; location: string; preferredDate: string; heardFrom?: string }`
    Limits: name 1..80, concern 1..120, note ≤ 500, location 1..120, heardFrom ≤ 80; strict object;
    `website` honeypot; date `YYYY-MM-DD` between today and today+90 in India time.
  - `ConsultationFees = { clinicFee: number; onlineFee: number }`
  - `parseConsultationFees(value: unknown): ConsultationFees | null` (null unless both are integers and
    `0 < onlineFee <= clinicFee <= 10_000_000`)
  - `CONSULTATION_SETTINGS_KEY = 'consultation'`
  - `newToken(): { token: string; hash: string }` (32 random bytes, base64url; sha256 hex) and
    `tokenMatches(token: string, hash: string): boolean` (constant-time)
  - `formatRupees(paise: number): string` → `"₹400"`, `"₹1,299.50"`
  - `formatBookingDate(isoDate: string): string` → `"22 Dec 2026"`
  - `bookingReceivedText(v: { location: string; date: string }): string` and
    `paymentReceivedText(v: { amount: string; location: string; date: string }): string`, exactly the two
    texts in the spec's Messages table.
  - `ConsultationState = { payment: 'pending' | 'paid' | 'unpaid'; amount?: number; sent: SendKind[] }`,
    `SendKind = 'booking_received' | 'payment_received'`, `stateOf(answers: unknown): ConsultationState | null`,
    `withState(answers: unknown, state: ConsultationState): Record<string, unknown>` (keeps other keys).

- [ ] **Step 1:** Write failing tests: every Review Focus 5 case; fees (`{50000,40000}` ok, online > clinic
  null, zero null, strings null); token round trip and mismatch; `formatRupees(40000) === '₹400'`;
  `formatBookingDate('2026-12-22') === '22 Dec 2026'`; both message texts equal to the spec strings;
  `withState` keeps `visitType` and `note`.
- [ ] **Step 2:** Run `npx pnpm@9.15.9 --filter @store/api test -- consultation.test.ts`. Expected: fail,
  module not found.
- [ ] **Step 3:** Implement the functions above.
- [ ] **Step 4:** Run the test. Expected: pass.
- [ ] **Step 5:** Commit `feat(consultation): input, fee, token and message rules`.

### Task 3: Messages (`lib/consultation-notify.ts`)

**Files:**
- Create: `apps/api/src/lib/consultation-notify.ts`, `apps/api/src/lib/emails/consultation-received.ts`
- Test: `apps/api/src/consultation.test.ts` (extend)

**Interfaces:**
- Consumes: Task 2; `sendEmail`, `emailConfigured` (`lib/email.ts`); `sendTemplate`, `whatsappConfigured`,
  `isAllowedRecipient` (`lib/whatsapp.ts`); `isPhoneOptedOut` (`lib/notifications.ts`); the email layout
  helpers the other files in `lib/emails/` use.
- Produces:
  - `claimSend(state: ConsultationState, kind: SendKind): ConsultationState | null` (pure: null when
    `kind` is already in `sent`)
  - `notifyConsultation(appointmentId: string, kind: SendKind, log: Log): Promise<void>`: never throws.
    In one transaction: lock the appointment row, `claimSend`, write the new state; after commit send the
    email (only if the row has an email and email is configured) and the WhatsApp template
    (`consultation_booking_received` with `[name, location, date]`, or `consultation_payment_received` with
    `[name, amount, location, date]`), repeating the caller checks `notifyAppointmentConfirmed` makes.
    Log only the appointment id, the kind and an error code.
  - `consultationEmail(kind: SendKind, v: { name: string; location: string; date: string; amount?: string }): { subject: string; html: string; text: string }`.
    Subjects: "We received your booking" and "We received your payment". No concern, note or visit type.

- [ ] **Step 1:** Failing tests: `claimSend` returns a state with the kind once, then null; the email text
  contains the location and date and none of a sample concern or note; the payment email contains `₹400`.
- [ ] **Step 2:** Run. Expected: fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: pass.
- [ ] **Step 5:** Commit `feat(consultation): booking and payment messages, sent once`.

### Task 4: Payments and public routes

**Files:**
- Create: `apps/api/src/lib/consultation-payments.ts`, `apps/api/src/routes/consultation.ts`
- Modify (hook lines): `apps/api/src/index.ts` (register), `apps/api/src/routes/webhooks.ts` (two lines),
  `apps/api/src/jobs/reconcile-payments.ts` (one line), `apps/admin/src/pages/Reconciliation.tsx`
  (`CONSULT-` label)
- Test: `apps/api/src/consultation-payments.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3; `razorpay.createOrder`, `verifyPaymentSignature`, `fetchPayment`,
  `razorpayKeyId` (`lib/razorpay.ts`); the `DbPayment` type the reconciliation job uses; `isFeatureEnabled`.
- Produces (own helpers, no yoga import): `apps/api/src/lib/consultation-razorpay.ts` with
  `fetchOrderPayments(orderId: string): Promise<Array<{ id: string; status: string; amount: number; currency: string }>>`
  (GET `/v1/orders/{id}/payments` with the Razorpay key env vars); in `consultation-payments.ts`
  `isMissingTable(err: unknown): boolean` (Postgres `42P01`, also under `err.cause`) and
  `ORDER_REUSE_MS = 15 * 60_000`.
- Produces (pure, tested):
  - `decidePay(prior: { status: string; amount: number; createdAt: Date } | null, gateway: { captured: boolean } | null, fee: number, now: Date): 'new_order' | 'reuse' | 'confirm_prior'`
    — `confirm_prior` when the gateway shows a captured payment; `reuse` when prior is `created`, same
    amount and younger than `ORDER_REUSE_MS`; else `new_order`.
  - `decideConfirm(row: { status: string; amount: number; currency: string }, paid: { amount?: number; currency?: string }): 'confirm' | 'noop' | 'mismatch'`
- Produces (database):
  - `confirmConsultationPayment(providerOrderId: string, opts: { providerPaymentId?: string; amount?: number; currency?: string; log?: Log }): Promise<'confirmed' | 'noop' | 'missing' | 'mismatch'>`
    — locks the payment row then the appointment row; sets `captured` and state `paid` with `amount`; after
    commit `void notifyConsultation(id, 'payment_received', log)`. `'missing'` for an unknown order or a
    missing table.
  - `markConsultationPaymentFailed(providerOrderId: string): Promise<void>` (quiet on a missing table)
  - `consultationPaymentsForReconcile(start: Date, end: Date, gatewayOrderIds: readonly string[]): Promise<DbPayment[]>`
    with order label `CONSULT-<first 8 of appointment id>`; `[]` on a missing table.
- Routes (all rate-limited 5/min per IP; 404 `not_found` when `appointments` is off; 503 without a database):
  - `GET /v1/consultation/config` → `{ bookingEnabled: true, paymentEnabled: boolean, clinicFee: number | null, onlineFee: number | null }`.
    `paymentEnabled` is true only with the flag on, Razorpay configured and usable fees; fees are null otherwise.
  - `POST /v1/consultation/book` body `ConsultationInput` + `website` → inserts the appointment
    (`kind 'appointment'`, `source 'website'`, `status 'new'`, `topic` = concern, `heardFrom`,
    `answers { visitType, note, _consultation: { payment: 'unpaid', sent: [] } }`), then
    `void notifyConsultation(id, 'booking_received')`. Answers `{ ok: true }`. Honeypot: `{ ok: true }`, nothing saved.
  - `POST /v1/consultation/pay` body as `book`, plus optional `token` and `appointmentId` for a retry →
    404 when `consultation_payments` is off; 409 `fees_not_set`. First call inserts the appointment with
    state `pending`; a retry (valid token for that appointment) reuses it. Then `decidePay`. Answers
    `{ status: 'pay', appointmentId, token, orderId, amount, currency, keyId }` or `{ status: 'paid' }`.
  - `POST /v1/consultation/pay/verify` body `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }`
    → signature, then `fetchPayment` must be captured for that order, then `confirmConsultationPayment`.
    `{ ok: true }`, or 400 `invalid_signature`, 409 `not_captured` / `mismatch` (logged with payment row id
    and the two amounts only).
  - `POST /v1/consultation/pay/release` body `{ appointmentId, token }` → if state is `pending`, set
    `unpaid` and `void notifyConsultation(id, 'booking_received')`; any other state is a no-op. `{ ok: true }`.
- Webhook hook: in the `else` branch (no shop payment row), as its own statement:
  `const consult = await confirmConsultationPayment(providerOrderId, {...}); if (consult === 'mismatch') req.log.error(...)`.
  An order id is in at most one table, so an unknown one answers `'missing'` and costs one indexed lookup.
  In `payment.failed`: `await markConsultationPaymentFailed(providerOrderId).catch((e) => req.log.error(e));`.
- Refunds: `markConsultationRefunded(providerPaymentId: string): Promise<void>` sets `refunded` (quiet on a
  missing table or unknown payment), called from the webhook's existing refund branch with one hook line if
  that branch exposes the payment id; if it does not, leave refunds to reconciliation and say so in the report.

- [ ] **Step 1:** Failing tests for `decidePay` (Review Focus 1 and 4: captured at gateway → `confirm_prior`;
  created, same amount, 5 min old → `reuse`; created, same amount, 16 min → `new_order`; created, other
  amount → `new_order`; failed → `new_order`; null → `new_order`) and `decideConfirm` (Review Focus 2:
  captured row → `noop`; amount or currency differs → `mismatch`; created and equal → `confirm`; amount
  undefined → `confirm`).
- [ ] **Step 2:** Run `--filter @store/api test -- consultation-payments.test.ts`. Expected: fail.
- [ ] **Step 3:** Implement the lib, then the routes, then the hook lines.
- [ ] **Step 4:** Run the API tests and `npx pnpm@9.15.9 --filter @store/api typecheck`. Expected: pass.
- [ ] **Step 5:** Update the hook table in `CONSULTATION.md`. Commit
  `feat(consultation): booking and payment routes, webhook and reconciliation hooks`.

### Task 5: Admin (fees and paid badge)

**Files:**
- Create: `apps/api/src/routes/admin-consultation.ts`, `apps/admin/src/lib/consultation-api.ts`,
  `apps/admin/src/pages/consultation/ConsultationBadge.tsx`, `ConsultationFees.tsx`
- Modify (hook lines): `apps/api/src/routes/admin.ts` (register), `apps/admin/src/pages/Appointments.tsx`
  (badge in the list row and the detail), `apps/admin/src/pages/Settings.tsx` (one line rendering the section)
- Test: `apps/api/src/consultation.test.ts` (fees body schema)

**Interfaces:**
- Consumes: `parseConsultationFees`, `CONSULTATION_SETTINGS_KEY`, `stateOf`; `perm`, `auditInTx` as
  `admin-whatsapp.ts` uses them.
- Produces:
  - `GET /v1/admin/consultation/fees` (`settings.read`) → `{ clinicFee, onlineFee, paymentsEnabled }`
  - `PUT /v1/admin/consultation/fees` (`settings.manage`) body `{ clinicFee, onlineFee }` strict → 400
    `invalid` unless `parseConsultationFees` accepts it; upsert and audit `settings.update` with before/after.
  - `ConsultationBadge({ answers })`: "Paid ₹400", "Payment not completed", or nothing for `unpaid` / no state.
  - `ConsultationFees()`: two rupee inputs, save, the rule shown as help text, a note when payments are off.

- [ ] **Step 1:** Failing test: the PUT body schema rejects online > clinic, negatives, extra keys.
- [ ] **Step 2:** Implement the routes and register them.
- [ ] **Step 3:** Implement the admin client, the two components and the three hook lines. Follow the
  existing Settings and Appointments markup and classes.
- [ ] **Step 4:** Run `--filter @store/api test`, `--filter @store/admin typecheck` and `lint`. Expected: pass.
- [ ] **Step 5:** Update `CONSULTATION.md`. Commit `feat(consultation): admin fees and payment badge`.

### Task 6: Storefront page

**Files:**
- Create: `packages/storefront-kit/src/consultation.ts`, `apps/storefront/src/content/consultation.ts`,
  `apps/storefront/src/lib/consultation.ts`, `apps/storefront/src/app/book-consultation/page.tsx`,
  `apps/storefront/src/components/consultation/{consultation-form,fee-box,booking-done}.tsx`
- Modify: `packages/storefront-kit/src/index.ts` and `api.ts` (hook lines), `apps/storefront/src/app/sitemap.ts`,
  `apps/storefront/src/content/site.ts` (`bookingHref = "/book-consultation"`)
- Test: `apps/storefront/src/lib/consultation.test.ts`

**Interfaces:**
- Consumes: Task 4 routes; the Razorpay Checkout loader the shop checkout uses;
  `clinics` (`content/site.ts`); `engagement.appointmentFormOpened` and the existing booked event.
- Produces:
  - Kit `createConsultationApi(request)` → `{ config(), book(input), pay(input, retry?), verify(body), release(body) }`,
    types `ConsultationInput`, `ConsultationConfig`, `PayResult` matching Task 4, exposed as `storeApi.consultation`.
  - `content/consultation.ts`: `CONCERNS` (the bot's list from `brand/whatsapp/flow.json` + "Other"),
    `HEARD_FROM`, `VISIT_TYPES`, and all page copy.
  - `lib/consultation.ts`: `validateConsultation(values): Record<string, string>` (field → message),
    `dateBounds(now: Date): { min: string; max: string }` (India time), `secondaryLabel(location: string): string`
    ("Book now, pay later" for `Online Consultation`, else "Book now, pay at the clinic").
  - Page: metadata title "Book your consultation", canonical `/book-consultation`, in the sitemap.

Behaviour, from the spec: fields and required marks as its table; errors under each field and focus moved to
the first invalid one; fee box and "Pay ₹X now" only when `config.paymentEnabled`; the amount on the button
after `pay` comes from the `pay` response; payment window dismissed or failed → "Try again" and "Book
without paying"; success state in place with no query string; when `config` fails or bookings are off, the
pre-filled WhatsApp link (name, phone, clinic, date only); honeypot field; buttons disabled while sending;
`?from=` read once for the analytics event and accepted only if it matches `/^[a-z0-9-]{1,40}$/`.

- [ ] **Step 1:** Run the ui-ux-pro-max design-system search for this page and read `docs/design-system.md`.
- [ ] **Step 2:** Failing tests for `validateConsultation` (missing required fields, bad phone, empty
  email ok), `dateBounds` (23:59 and 00:01 India time), `secondaryLabel`.
- [ ] **Step 3:** Implement the kit client and lib; run the test. Expected: pass.
- [ ] **Step 4:** Build the page and components.
- [ ] **Step 5:** Run `--filter @store/storefront typecheck`, `lint` and a build with
  `NEXT_PUBLIC_API_URL` empty. Expected: pass, `/book-consultation` in the route table.
- [ ] **Step 6:** Check the page against the skill's pre-delivery checklist (360 px, focus states, contrast,
  44 px targets, labels) by reading the markup; record what could not be checked without a browser.
- [ ] **Step 7:** Commit `feat(consultation): book your consultation page`.

### Task 7: Send every enquiry-form trigger to the page

**Files:**
- Modify: every storefront file where a link or call opens the enquiry form today; `components/layout/booking-popup.tsx`;
  `app/layout.tsx`; `components/layout/{whatsapp-fab,mobile-tab-bar}.tsx`; `components/sections/home/{hero,hero-carousel,book-sheet}.tsx`;
  the `BookForm` uses in speciality, insurance and disease components
- Delete: `components/sections/home/book-form.tsx` when unused
- Test: `apps/storefront/src/lib/consultation.test.ts` (extend)

**Interfaces:**
- Consumes: `bookingHref`.
- Rule (binding, from the spec): a trigger changes only if it opens the enquiry form today, that is, an
  `<a>` whose `href === ctaHref` without `data-chat`, or a `useBooking().open()` call, or an inline
  `BookForm`. Anything that reaches WhatsApp today is left exactly as it is. `ctaHref` itself is unchanged.

- [ ] **Step 1:** List every `ctaHref`, `useBooking`, `BookForm` and `href === "appointment"` use with
  file:line, today's behaviour and the outcome (page / unchanged). Save the table in the task report.
- [ ] **Step 2:** Failing test: `bookingHref === "/book-consultation"`, and a source scan asserting no file
  under `apps/storefront/src` imports `book-form` or calls `useBooking().open`.
- [ ] **Step 3:** Switch each "page" trigger to an internal link to `bookingHref` (add `?from=<placement>`
  where the area is known), without `external`. Replace inline forms with a "Book your consultation" button
  in the same visual slot. Remove the interceptor and popup markup; keep or drop `BookingProvider` whichever
  leaves less code.
- [ ] **Step 4:** Run storefront typecheck, lint, tests and the build. Expected: pass.
- [ ] **Step 5:** Commit `feat(consultation): appointment buttons open the booking page`.

### Task 8: Docs and final check

**Files:**
- Modify: `CONSULTATION.md`, `docs/feature-flags.md`, `docs/plans/2026-12-19-consultation-booking.md` (status line)

- [ ] **Step 1:** Complete `CONSULTATION.md`: files, final hook table with line numbers (verify with
  `grep -rn "see CONSULTATION.md" apps packages`), operator rules (paid but not marked: wait for Razorpay
  retries or check Reconciliation; refunds in the Razorpay dashboard; changing fees), and the go-live order:
  migration and SQL, `appointments` on, email check, test payment with webhook replay and refund,
  `consultation_payments` on, WhatsApp templates approved.
- [ ] **Step 2:** Add `consultation_payments` to `docs/feature-flags.md`.
- [ ] **Step 3:** Run `npx pnpm@9.15.9 check`. Expected: green. Confirm `git diff main --stat -- pnpm-lock.yaml` is empty.
- [ ] **Step 4:** Commit `docs(consultation): module guide and flag docs`.

## Deferred until a database and test keys are available

Migration and RLS file applied; each route against the database; a Razorpay test payment, tab-closed
webhook, replay, refund and reconciliation run; one email and one WhatsApp send; the page in a browser at
360 px with keyboard only.
