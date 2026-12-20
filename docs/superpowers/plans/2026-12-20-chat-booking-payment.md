# Pay for a consultation from the chat: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A consultation booked in the website chat or on WhatsApp ends with "Pay now" (online fee, discount shown) and "Pay at centre"; "Pay now" opens `/book-consultation` filled in, with Razorpay opening at once.

**Architecture:** The chat keeps saving the booking as today, now marked `_consultation.payment = 'offered'` and handed back with an HMAC payment link (`/book-consultation#pay=<id>.<token>`). The booking page opens the link, fills the form and pays through the existing consultation payment code; the first order for a chat booking is one new branch in `POST /v1/consultation/pay`. WhatsApp gets the same link as a `cta_url` button, a "Pay at centre" reply button handled before the menu runner, and one reminder after 2 hours.

**Tech Stack:** Fastify + Drizzle (apps/api), Next.js App Router (apps/storefront), Vite React admin (apps/admin), `node:test` via `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-20-chat-booking-payment-design.md`

## Global Constraints

- Work on branch `feature/doctors-banner-copy`. Commit by path only (`git commit -m "…" -- <paths>`), never `git add -A`, `git add .` or `commit -a`: `apps/storefront/src/components/layout/footer.tsx`, `apps/storefront/src/content/site.ts` and `apps/storefront/src/types/index.ts` hold another session's uncommitted work and must not be committed or changed.
- Commit messages `type(scope): description`; no co-author or AI attribution lines. Author must be `thecoderhouse@gmail.com` (check `git config user.email`).
- Keva-only code, kept out of the commerce engine. Every new line in an engine-owned file that is not already Keva-only (`routes/webhooks.ts`, `jobs/index.ts`, `apps/admin/src/pages/Appointments.tsx`, `packages/storefront-kit/src/api.ts`…) carries `// consultation (client module, see CONSULTATION.md)`. Files already Keva-only: `lib/whatsapp-bot/{flow,runner,inbound,process,web}.ts`, `routes/chat.ts`, every `consultation*` file.
- No migration. New state lives in `appointments.answers._consultation`.
- No behaviour change while `consultation_payments` is off, Razorpay keys are missing or the `consultation` fees row is invalid: no offer, chat and WhatsApp exactly as today.
- No health data (concern, visit type) in a URL query, an analytics event or a log line. Logs carry ids and error codes only.
- Never flip a feature flag or write test rows in Keva's Supabase: the live API shares it.
- All amounts are paise from the `consultation` settings row; no rupee amount is written into code or copy.
- API tests: `pnpm --filter api test`. Storefront tests: `apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts`. Whole repo: `pnpm check`. Baseline: 459 API tests pass.

## Review Focus

- A link opened after the booking's preferred date (not paid): "This link has expired", normal empty form. Test in Task 1 (`isLinkExpired`).
- Fees equal (no discount): no strikethrough, no "Save ₹X" line in the chat card or WhatsApp text. Tests in Task 1 (`offerSaving`) and Task 5 (`offerMessages`).
- A WhatsApp user whose number Meta hides (BSUID, `phone` null) or a stored phone that is not an Indian mobile: phone not locked, page asks for it. Test in Task 1 (`linkDetails`).
- A centre name the page does not list ("Hesarghatta", "Whitefield" vs "Bangalore - Whitefield / ITPL"): still selected. Test in Task 7 (`matchClinic`).
- "Pay at centre" tapped twice, after paying, or on a refunded booking: one state change, the right reply, no second "booking received". Test in Task 1 (`payAtCentreDecision`).

---

### Task 1: Consultation state and pure link/offer rules (API)

**Files:**
- Modify: `apps/api/src/lib/consultation.ts`
- Create: `apps/api/src/lib/consultation-offer.ts`
- Test: `apps/api/src/consultation-offer.test.ts`, `apps/api/src/consultation.test.ts`

**Interfaces:**
- Produces (consultation.ts): `PaymentState = 'offered' | 'pending' | 'paid' | 'unpaid' | 'refunded'`; `ConsultationState.reminded?: true` (parsed by `stateOf`).
- Produces (consultation-offer.ts):
  - `CONSULTATION_PAGE_PATH = '/book-consultation'`
  - `payLinkToken(appointmentId: string, secret: string): string`
  - `payLinkTokenOpens(appointmentId: string, token: string, secret: string): boolean`
  - `payLinkUrl(siteUrl: string, appointmentId: string, token: string): string`
  - `isLinkExpired(preferredDate: string | null, payment: PaymentState, now: Date): boolean`
  - `interface LinkDetails { name: string; phone: string; email: string; visitType: 'new' | 'followup' | ''; concern: string; location: string; preferredDate: string }`
  - `linkDetails(row: { name: string | null; phone: string | null; email: string | null; topic: string | null; location: string | null; preferredDate: string | null; source: string; answers: unknown }): { details: LinkDetails; phoneLocked: boolean }`
  - `offeredAnswers(answers: Record<string, unknown>, visitType: string | undefined): Record<string, unknown>`
  - `linkUpdateValues(input: ConsultationInput, opts: { phoneLocked: boolean; answers: unknown; state: ConsultationState }): { name: string; email: string | null; topic: string; location: string; preferredDate: string; phone?: string; answers: Record<string, unknown> }`
  - `payAtCentreDecision(state: PaymentState | null): 'mark' | 'already' | 'paid' | 'ignore'`
  - `offerSaving(fees: ConsultationFees): number` (clinic − online, 0 when equal)
  - `interface ChatOffer { appointmentId: string; token: string; clinicFee: number; onlineFee: number; location: string; preferredDate: string; concern: string }`

- [ ] **Step 1: Write the failing tests**

In `consultation.test.ts`: `stateOf({ _consultation: { payment: 'offered', sent: [] } })` returns `payment: 'offered'`; `stateOf({ _consultation: { payment: 'offered', sent: [], reminded: true } }).reminded === true`; `reminded: 'yes'` is dropped.

In `consultation-offer.test.ts` (id `11111111-2222-4333-8444-555555555555`, secret `'s3cret'`):
- `payLinkToken(id, 's3cret')` is stable, base64url (`/^[A-Za-z0-9_-]{43}$/`), differs for another id and another secret.
- `payLinkTokenOpens(id, token, 's3cret')` true; false for a token one character off, for `''`, and for the other id.
- `payLinkUrl('https://kevaayurveda.com', id, token) === 'https://kevaayurveda.com/book-consultation#pay=' + id + '.' + token`.
- `isLinkExpired('2026-12-19', 'offered', new Date('2026-12-20T06:00:00Z'))` true; `'2026-12-20'` false; `'2026-12-19'` with `'paid'` false; `null` false. India time: `new Date('2026-12-19T20:00:00Z')` (01:30 IST on the 20th) makes `'2026-12-19'` expired.
- `linkDetails` for a WhatsApp row `{ phone: '919876543210', source: 'whatsapp', answers: { visitType: 'new' }, … }` gives `phone: '9876543210'`, `phoneLocked: true`, `visitType: 'new'`; same row with `phone: null` gives `phone: ''`, `phoneLocked: false`; `phone: '12345'` gives `phoneLocked: false`; a `chatbot` row with a valid phone gives `phoneLocked: false`; `answers.visitType: 'other'` gives `visitType: ''`; nulls become `''`.
- `offeredAnswers({ concern: { id: 'skin', title: 'Skin Care' } }, 'followup')` keeps `concern`, adds `visitType: 'followup'` and `_consultation: { payment: 'offered', sent: [] }`; with `undefined` adds no `visitType`.
- `linkUpdateValues` with `phoneLocked: true` has no `phone` key; with `false` has the input phone; `answers.visitType` is the input's; `whatsappUpdates: false` puts `whatsapp: false` in `_consultation`; `userId` from input lands in `_consultation.userId`; other answer keys are kept.
- `payAtCentreDecision`: `'offered'`→`'mark'`, `'pending'`→`'mark'`, `'unpaid'`→`'already'`, `'paid'`→`'paid'`, `'refunded'`→`'ignore'`, `null`→`'ignore'`.
- `offerSaving({ clinicFee: 50000, onlineFee: 40000 }) === 10000`; equal fees `=== 0`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter api test`
Expected: FAIL, `consultation-offer` module not found and the `offered` assertions failing.

- [ ] **Step 3: Implement**

`consultation.ts`: add `'offered'` to `PaymentState` and `PAYMENT_STATES`; `reminded?: true` on `ConsultationState`, parsed in `stateOf` only when `=== true`.
`consultation-offer.ts`: token key = `createHmac('sha256', secret).update('keva-consultation-pay-link').digest()`, token = `createHmac('sha256', key).update(appointmentId).digest('base64url')`; compare with `timingSafeEqual` on equal-length buffers. Expiry compares against `istDate(now)` from `./appointments`. `linkDetails` locks the phone only when `source === 'whatsapp'` and the stored phone's last 10 digits match the page's `MOBILE_RE` rule (`/^[6-9]\d{9}$/`). Pure, no IO.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter api test`
Expected: PASS, all previous tests still green.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(api): payment link and offer rules for chat consultation bookings" -- apps/api/src/lib/consultation.ts apps/api/src/lib/consultation-offer.ts apps/api/src/consultation-offer.test.ts apps/api/src/consultation.test.ts
```
(Stage the new files first: `git add -- apps/api/src/lib/consultation-offer.ts apps/api/src/consultation-offer.test.ts`.)

### Task 2: Flow payment config and runner effect

**Files:**
- Modify: `apps/api/src/lib/whatsapp-bot/flow.ts`, `apps/api/src/lib/whatsapp-bot/runner.ts`, `brand/whatsapp/flow.json`
- Test: `apps/api/src/whatsapp-flow.test.ts`, `apps/api/src/web-chat.test.ts`

**Interfaces:**
- Produces: save action field `payment?: { visitType?: string; skipIf?: Record<string, string[]> }`; save `Effect` gains `payment?: { visitType?: string }`; `paymentOfSave(config: SavePayment | undefined, answers: Record<string, Answer>): { visitType?: string } | undefined` exported from runner.ts.

- [ ] **Step 1: Write the failing tests**

`whatsapp-flow.test.ts`: a flow whose save action has `payment: { visitType: 'nope' }` fails to parse with a message naming `visitType`; `skipIf: { nope: ['x'] }` fails naming `skipIf`; a valid one parses.
`web-chat.test.ts` (real `brand/whatsapp/flow.json`): walking Consultation → New → Skin Care → BTM Layout → first day → a "heard" option gives a save effect with `payment: { visitType: 'new' }`; the same walk with Online Consultation gives `payment: undefined`; a Treatments booking gives `payment: undefined`.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter api test`
Expected: FAIL on the new assertions.

- [ ] **Step 3: Implement**

Schema in the `save` branch of `action`; validation in `superRefine` against `answerKeys`. `enter()` sets `payment` on the effect from `paymentOfSave`: undefined when the action has no `payment` or any `skipIf[key]` contains `answers[key]?.id`; otherwise `{ visitType: answers[config.visitType]?.id }` (key omitted when absent). In `flow.json`, `consult_booked.action` gains `"payment": { "visitType": "consultType", "skipIf": { "centre": ["online"] } }`.

- [ ] **Step 4: Run to verify they pass**

Run: `pnpm --filter api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(api): consultation saves in the menu can offer payment, except online" -- apps/api/src/lib/whatsapp-bot/flow.ts apps/api/src/lib/whatsapp-bot/runner.ts brand/whatsapp/flow.json apps/api/src/whatsapp-flow.test.ts apps/api/src/web-chat.test.ts
```

### Task 3: Link routes and the first order for a chat booking

**Files:**
- Create: `apps/api/src/lib/consultation-link.ts` (IO)
- Modify: `apps/api/src/routes/consultation.ts`

**Interfaces:**
- Consumes: Task 1 (`payLinkTokenOpens`, `isLinkExpired`, `linkDetails`, `linkUpdateValues`, `payAtCentreDecision`), `webChatSecret()` from `lib/whatsapp-bot/web.ts`, existing `loadConsultationFees`, `notifyConsultation`, `newToken`-style hashing (`sha256(token)` hex, as `tokenMatches` expects).
- Produces (consultation-link.ts):
  - `offerFees(): Promise<ConsultationFees | null>`: fees only when `appointments` and `consultation_payments` are on, `razorpayConfigured`, and the row is valid.
  - `loadLinkBooking(appointmentId: string, token: string): Promise<LinkBooking | null>` where `LinkBooking = { id; source; state: ConsultationState; row }` (null for a bad token, a missing row, a source other than `chatbot`/`whatsapp`, or no `_consultation` state).
  - `choosePayAtCentre(conn: DbTx | Db, appointmentId: string, opts: { waUserId?: string; input?: ConsultationInput }): Promise<'marked' | 'already' | 'paid' | 'ignore'>`: row lock, `waUserId` must match when given, optional details applied via `linkUpdateValues`, `mark` → `unpaid`.
  - `startLinkOrder(appointmentId: string, input: ConsultationInput, order: { providerOrderId; amount; currency; tokenHash }): Promise<'started' | 'not_open'>`: one transaction, row lock; only `offered`/`unpaid` → apply `linkUpdateValues`, set `pending`, insert the payment row.
- Produces (routes): `POST /v1/consultation/link`, `POST /v1/consultation/link/clinic`, and the new branch in `POST /v1/consultation/pay` (spec "API").

- [ ] **Step 1: Implement `consultation-link.ts`**

`phoneLocked` comes from `linkDetails(row)`. `choosePayAtCentre` returns the decision and changes nothing for `already`/`paid`/`ignore`.

- [ ] **Step 2: Add the routes**

- `link`: body `{ appointmentId: uuid, token: 1..128 }` strict; `appointments` flag; 20/min; 404 `not_found` when `loadLinkBooking` is null; 410 `{ error: 'expired' }` when `isLinkExpired`; answer `{ ...linkDetails(row), payment, amount? }`; `cache-control: no-store`.
- `link/clinic`: body `{ appointmentId, token, details? }`; `details` parsed with `parseConsultation` (400 `invalid` with fields); `choosePayAtCentre(db, id, { input })`; on `'marked'` send `notifyConsultation(id, 'booking_received', log)` (not awaited); answer `{ ok: true }` for `marked`/`already`/`paid`, 404 for `ignore`.
- `pay` retry branch: when `latestPayment(id)` is null and `loadLinkBooking(id, token)` opens and not expired: create the Razorpay order exactly as the first-attempt branch does (same receipt and notes), then `startLinkOrder(id, input, { …, tokenHash: sha256hex(token) })`; `'not_open'` → 409 `{ error: 'not_open' }`; 502 on order failure with nothing changed; answer `payAnswer(id, token, order)`. Every other path in `pay` is unchanged.

- [ ] **Step 3: Typecheck and test**

Run: `pnpm --filter api typecheck && pnpm --filter api test`
Expected: no type errors; all tests pass.

- [ ] **Step 4: Commit**

```bash
git add -- apps/api/src/lib/consultation-link.ts
git commit -m "feat(api): open a chat booking's payment link, pay at centre, first order from a link" -- apps/api/src/lib/consultation-link.ts apps/api/src/routes/consultation.ts
```

### Task 4: Website chat returns the offer

**Files:**
- Modify: `apps/api/src/lib/whatsapp-bot/web.ts`, `apps/api/src/routes/chat.ts`
- Test: `apps/api/src/web-chat.test.ts`

**Interfaces:**
- Consumes: Task 2 effect `payment`, Task 3 `offerFees`, Task 1 `offeredAnswers`, `payLinkToken`, `ChatOffer`.
- Produces: `WebSave.payment?: { visitType?: string }`; `POST /v1/chat` answer gains `offer?: ChatOffer` on the turn that saved an offered booking.

- [ ] **Step 1: Write the failing test**

`web-chat.test.ts`: `webChatTurn` releasing a held consultation save (contact given) returns `saves[0].payment` deep-equal `{ visitType: 'new' }`; an Online Consultation save has no `payment`.

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter api test`
Expected: FAIL on `payment`.

- [ ] **Step 3: Implement**

`toSaves` copies `e.payment`. In `chat.ts`, `saveWebBooking` returns `ChatOffer | null`: fees from `offerFees()` read once per request and only when some save has `payment`; a duplicate save returns null; an offered save inserts `answers: offeredAnswers(answers, payment.visitType)` with `.returning({ id })`; the offer carries `token: payLinkToken(id, webChatSecret())`, the fees, `location`, `preferredDate`, `concern` (`draft.topic`). The route adds `offer` only when non-null. Log lines unchanged (ids and kinds only).

- [ ] **Step 4: Run to verify it passes, typecheck**

Run: `pnpm --filter api typecheck && pnpm --filter api test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(api): website chat hands back a payment offer for consultation bookings" -- apps/api/src/lib/whatsapp-bot/web.ts apps/api/src/routes/chat.ts apps/api/src/web-chat.test.ts
```

### Task 5: WhatsApp offer, "Pay at centre" reply and reminder

**Files:**
- Modify: `apps/api/src/lib/consultation-offer.ts`, `apps/api/src/lib/whatsapp-bot/process.ts`, `apps/api/src/jobs/index.ts`
- Create: `apps/api/src/jobs/consultation-pay-reminders.ts`
- Test: `apps/api/src/consultation-offer.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces (consultation-offer.ts):
  - `PAY_AT_CENTRE_ID_PREFIX = '__clinic:'`; `payAtCentreReplyId(appointmentId: string): string`; `appointmentIdFromReplyId(replyId: string | undefined): string | null` (UUID only).
  - `offerMessages(o: { appointmentId: string; concern: string; location: string; preferredDate: string; url: string }, fees: ConsultationFees): WhatsAppMessageBody[]` (the `cta_url` then the one-button reply message).
  - `payAtCentreText(o: { location: string; preferredDate: string }, fees: ConsultationFees): string`; `ALREADY_PAID_TEXT`; `reminderText(o: { location: string; preferredDate: string }): string`.
  - `reminderDue(b: { createdAt: Date; state: ConsultationState }, lastInboundAt: Date | null, now: Date): boolean`.
- Produces (job): `startConsultationPayReminders(log: JobLogger, botLog: BotLog): void`.

Exact copy (amounts via `formatRupees`, dates via the runner's "Tue, 23 Dec" style; write a small `shortDate(iso)` in consultation-offer.ts):
- Offer body: `Your appointment\n{concern} · {location}\n{date}` then, only when saving > 0, `\n\n🏷 Save {saving}: pay {online} online instead of {clinic} at the centre`. Button: `Pay {online} now`.
- Reply message body: `Prefer to pay at the centre?`, button title `Pay at centre`.
- Pay at centre: `Your appointment at {location} on {date} is booked. Please pay {clinic} at the centre 🙏`
- Already paid: `Your payment is already received ✅`
- Reminder: `Just a reminder: your appointment at {location} on {date} is not confirmed yet.`

- [ ] **Step 1: Write the failing tests**

- `appointmentIdFromReplyId(payAtCentreReplyId(id)) === id`; `'__clinic:abc'`, `'__menu'`, `undefined` → null.
- `offerMessages(...)` with fees 50000/40000: first is `type: 'interactive'`, `interactive.type === 'cta_url'`, `action.parameters.display_text === 'Pay ₹400 now'`, `url` as given, body contains `Save ₹100` and `₹500`; second is reply buttons with one button `{ id: payAtCentreReplyId(id), title: 'Pay at centre' }`. With equal fees the body has no `Save`.
- `payAtCentreText({ location: 'BTM Layout', preferredDate: '2026-12-23' }, fees) === 'Your appointment at BTM Layout on Wed, 23 Dec is booked. Please pay ₹500 at the centre 🙏'`.
- `reminderDue`: true at created+2h01m with `offered`, not reminded, last inbound 2h ago; false at created+1h59m; false at created+22h01m; false when `reminded`; false when state is `unpaid`; false when last inbound is 23h01m ago or null.

- [ ] **Step 2: Run to verify they fail**

Run: `pnpm --filter api test`
Expected: FAIL.

- [ ] **Step 3: Implement the pure parts, run tests to PASS**

Run: `pnpm --filter api test`
Expected: PASS.

- [ ] **Step 4: Wire `process.ts`**

- `saveAppointment` returns the inserted id or null (repeat). For a save effect with `payment`, read `offerFees()` once per message; when non-null insert with `offeredAnswers(...)`, then `enqueueOutbox(tx, userId, offerMessages({ …, url: payLinkUrl(brand.siteUrl, id, payLinkToken(id, webChatSecret())) }, fees))` after the runner's own messages; add the count to `queued`.
- Before the human-mode check and before `step()`: `appointmentIdFromReplyId(mapped.input.replyId)`; when an id is found, call `choosePayAtCentre(tx, id, { waUserId: userId })`; `marked`/`already` → enqueue `payAtCentreText`; `paid` → `ALREADY_PAID_TEXT`; `ignore` → fall through to the runner as today. Session `node`/`answers` are not changed. No `notifyConsultation` here.

- [ ] **Step 5: Add the reminder job**

`startLockedInterval({ name: 'jobs:consultation-pay-reminders', everyMs: 5 * 60_000, initialDelayMs: 60_000, … })`. Idle unless `whatsapp_bot` is on and `offerFees()` is non-null. Select up to 20 appointments with `source = 'whatsapp'`, `answers->'_consultation'->>'payment' = 'offered'`, no `reminded`, created between 22 h and 2 h ago; join `wa_sessions` on `user_id = wa_user_id` for `lastInboundAt`; for each `reminderDue`: lock the row, set `reminded: true` via `withState`, enqueue `reminderText` + `offerMessages`, then `sendNextOutbox(userId, botLog)` after the claim. Register in `jobs/index.ts` with the consultation marker comment.

- [ ] **Step 6: Typecheck and test**

Run: `pnpm --filter api typecheck && pnpm --filter api test`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add -- apps/api/src/jobs/consultation-pay-reminders.ts
git commit -m "feat(api): WhatsApp payment offer, pay-at-centre reply and a 2-hour reminder" -- apps/api/src/lib/consultation-offer.ts apps/api/src/lib/whatsapp-bot/process.ts apps/api/src/jobs/consultation-pay-reminders.ts apps/api/src/jobs/index.ts apps/api/src/consultation-offer.test.ts
```

### Task 6: Kit types, admin badge, account label

**Files:**
- Modify: `packages/storefront-kit/src/consultation.ts`, `apps/admin/src/pages/consultation/ConsultationBadge.tsx`, `apps/storefront/src/components/consultation/my-appointments.tsx`, `apps/storefront/src/content/consultation.ts`

**Interfaces:**
- Produces (kit): `ConsultationLink = { appointmentId: string; token: string }`; `LinkDetails` (as Task 1); `LinkBooking = { details: LinkDetails; phoneLocked: boolean; payment: ConsultationPayment; amount?: number }`; `ConsultationPayment = 'offered' | 'pending' | 'paid' | 'unpaid' | 'refunded'`; `ChatOffer` (as Task 1); API `link(body: ConsultationLink): Promise<LinkBooking>` and `linkClinic(body: ConsultationLink & { details?: WithHoneypot }): Promise<{ ok: true }>`. `MyConsultation.payment` uses `ConsultationPayment | null`.

- [ ] **Step 1: Implement**

Badge: `offered` → `<span className="badge draft">Payment not chosen</span>`; `unpaid` → `<span className="badge">Pay at clinic</span>`; type gains `'offered'`. Account page: `offered` → `copy.mine.notPaidYet = "Not paid yet"`.

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git commit -m "feat(consultation): link API in the kit, payment-not-chosen and pay-at-clinic labels" -- packages/storefront-kit/src/consultation.ts apps/admin/src/pages/consultation/ConsultationBadge.tsx apps/storefront/src/components/consultation/my-appointments.tsx apps/storefront/src/content/consultation.ts
```

### Task 7: Booking page link mode

**Files:**
- Modify: `apps/storefront/src/lib/consultation.ts`, `apps/storefront/src/components/consultation/consultation-form.tsx`, `apps/storefront/src/content/consultation.ts`
- Test: `apps/storefront/src/lib/consultation.test.ts`

**Interfaces:**
- Consumes: Task 6 kit API and types.
- Produces (lib): `parsePayLink(hash: string): ConsultationLink | null`; `matchClinic(location: string, names: readonly string[]): { value: string; extra: boolean }`; `valuesFromLink(d: LinkDetails, names: readonly string[]): { values: ConsultationValues; extraClinic: string | null }`.

- [ ] **Step 1: Write the failing tests**

- `parsePayLink('#pay=' + id + '.' + tok)` → `{ appointmentId: id, token: tok }`; `''`, `'#pay=abc'`, `'#pay=' + id`, `'#other=1'` → null; a token over 128 chars → null.
- `matchClinic('Bangalore - BTM Layout', names)` exact; `'BTM Layout'` → `'Bangalore - BTM Layout'`; `'Whitefield'` → `'Bangalore - Whitefield / ITPL'`; `'Mysore'` → `'Mysore'`; `'Hesarghatta'` → `{ value: 'Hesarghatta', extra: true }`; `''` → `{ value: '', extra: false }`. Use the real page list (clinics minus Online Consultation).
- `valuesFromLink` keeps `phone`, `visitType`, `concern` (a concern not in `CONCERNS` becomes `''`), date, and sets `extraClinic` for Hesarghatta.

- [ ] **Step 2: Run to verify they fail**

Run: `apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the helpers, run tests to PASS**

Same command. Expected: PASS.

- [ ] **Step 4: Link mode in the form**

- First effect (declared before the `appointmentFormOpened` effect): `parsePayLink(window.location.hash)`; when found, `history.replaceState(null, '', pathname + search)` at once, keep the link in state, status `loading`.
- Call `storeApi.consultation.link(link)`: `paid` → `setDone({ payment: { kind: 'paid', amount }, … confirmed: true })`; 410 → notice `copy.link.expired` and the normal form; 404/other → `copy.link.invalid` and the normal form; otherwise `valuesFromLink` into `valuesRef`/`values`, `phoneLocked` makes the phone field read-only with `copy.link.phoneLocked` hint, `extraClinic` adds one option to the clinic select.
- Auto-pay: one effect, guarded by a ref, runs when link status is ready, `config.kind === 'ready'`, `payAvailable`, and `validateConsultation(values)` has no errors → `void pay()`.
- `payOnce` passes `session ?? link ?? undefined` as the retry.
- `book()` in link mode without a session calls `storeApi.consultation.linkClinic({ ...link, details: input })` and completes `{ kind: 'later' }`; failures as `book()` handles them.
- Nothing else changes for a visit without `#pay=`.

Copy (`content/consultation.ts`, under `link`): `loading: "Loading your booking…"`, `expired: "This payment link has expired. Please book again below."`, `invalid: "We couldn't open that payment link. Please book below."`, `phoneLocked: "From your WhatsApp number"`.

- [ ] **Step 5: Typecheck and lint**

Run: `pnpm --filter storefront typecheck && pnpm --filter storefront lint`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(storefront): booking page opens a chat booking's payment link and pays at once" -- apps/storefront/src/lib/consultation.ts apps/storefront/src/lib/consultation.test.ts apps/storefront/src/components/consultation/consultation-form.tsx apps/storefront/src/content/consultation.ts
```

### Task 8: Website chat offer card

**Files:**
- Modify: `apps/storefront/src/lib/chatbot.ts`, `apps/storefront/src/components/chat/chat-provider.tsx`, `apps/storefront/src/components/chat/chat-step.tsx`, `apps/storefront/src/content/chatbot.ts`
- Test: `apps/storefront/src/lib/chatbot.test.ts`

**Interfaces:**
- Consumes: Task 4 `offer`, Task 6 `ChatOffer` and `linkClinic`.
- Produces: `ChatTurn.offer?: ChatOffer`; `ChatState.offer: ChatOffer | null`; action `{ type: 'offerChosen' }`; `payLinkHref(o: ChatOffer): string` = `/book-consultation#pay=<id>.<token>`; `offerView(o: ChatOffer): { online: number; clinic: number; saving: number }`.

- [ ] **Step 1: Write the failing tests**

- A `received` turn with `offer` sets `state.offer`; a later turn without one keeps it until `offerChosen`; `offerChosen` clears it; `restart` clears it.
- `payLinkHref` exact string; `offerView` saving 10000 for 50000/40000 and 0 when equal.

- [ ] **Step 2: Run to verify they fail**

Run: `apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement state and helpers, run tests to PASS**

Same command. Expected: PASS.

- [ ] **Step 4: Offer card**

In `chat-step.tsx`, when `state.offer` is set and the reply is `none`, render `PayOffer` in place of `DoneActions`: summary line `{concern} · {location}` and the date ("Wed, 23 Dec"); when saving > 0 a gold pill `Save {saving} when you pay online`; primary button (filled `primary` style, full width) `Pay now {online}` plus `<s>{clinic}</s>` when saving > 0; secondary button (`chip` style, full width) `Pay at centre {clinic}`. First control carries `data-chat-focus`. Pay now: `window.location.assign(payLinkHref(offer))`. Pay at centre: provider calls `storeApi.consultation.linkClinic({ appointmentId, token })`; on success append a bot text bubble `Your appointment at {location} on {date} is booked. Please pay {clinic} at the centre.` and dispatch `offerChosen` (the usual end buttons then show); on failure show `chatbot.offer.failed` under the buttons and keep them. Amounts via the site's `formatInr`.

Copy in `content/chatbot.ts` under `offer`: `title: "Confirm your appointment"`, `save: (amount) => \`Save ${amount} when you pay online\``, `payNow: "Pay now"`, `payAtCentre: "Pay at centre"`, `booked: (location, date, amount) => …`, `failed: "Sorry, that didn't go through. Please try again or call us."`, `groupLabel: "How would you like to pay?"`.

- [ ] **Step 5: Typecheck and lint**

Run: `pnpm --filter storefront typecheck && pnpm --filter storefront lint`
Expected: clean.

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(storefront): chat ends a consultation booking with Pay now and Pay at centre" -- apps/storefront/src/lib/chatbot.ts apps/storefront/src/lib/chatbot.test.ts apps/storefront/src/components/chat/chat-provider.tsx apps/storefront/src/components/chat/chat-step.tsx apps/storefront/src/content/chatbot.ts
```

### Task 9: Docs, full check, visual check

**Files:**
- Modify: `CONSULTATION.md`, `CHATBOT.md`, `brand/whatsapp/README.md`

- [ ] **Step 1: Docs**

CONSULTATION.md: the `offered` state and `reminded`, the link format and expiry, the two routes and the pay branch with their rate limits, the hook line in `jobs/index.ts` (and any other engine-file hook), the reminder job, operator rules ("Payment not chosen", "Pay at clinic"), go-live checks: reload the menu, one website-chat payment and one WhatsApp link payment on Android and iPhone inside WhatsApp's browser, Render plan for the reminder, `BRAND_SITE_URL` at launch. CHATBOT.md: the offer card. brand/whatsapp/README.md: the save action's `payment` config and the reload command.

- [ ] **Step 2: Full check**

Run: `pnpm check`
Expected: typecheck, lint, tests and boundaries all pass.

- [ ] **Step 3: Visual check against a mock API**

Write a throwaway mock (scratchpad, not committed) answering `/v1/consultation/config`, `/v1/consultation/link`, `/v1/consultation/link/clinic` and `/v1/chat` (one canned offer turn), run the storefront with `NEXT_PUBLIC_API_URL` pointing at it and `NEXT_PUBLIC_BOOKINGS_ENABLED=true`, and check at 360 px and desktop: the chat card (discount pill, two buttons, Pay at centre bubble) and `/book-consultation#pay=…` (hash gone from the address bar, fields filled, phone read-only for a WhatsApp booking, Hesarghatta selectable, expired notice on a 410).

- [ ] **Step 4: Commit docs**

```bash
git commit -m "docs: chat payment offer, link and reminder in the consultation and chat guides" -- CONSULTATION.md CHATBOT.md brand/whatsapp/README.md
```
