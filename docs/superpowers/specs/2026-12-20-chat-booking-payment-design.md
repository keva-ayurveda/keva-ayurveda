# Pay for a consultation from the chat (website and WhatsApp): design

Date: 20 Dec 2026. Branch: `feature/doctors-banner-copy` (the user asked for this branch).
Status: approved in conversation on 20 Dec 2026.

## Why

Keva wants people who book a consultation in a chat to pay for it online, which cuts no-shows. Paying stays optional:
a patient may still pay at the centre, but the chat makes the online discount (₹400 online against ₹500 at the
centre today) the obvious choice. The same choice reaches WhatsApp once the bot is connected to Keva's number.

## Goals

- At the end of a consultation booking in the website chat, show two buttons: **Pay now** (online fee, clinic fee
  struck through, "Save ₹X" highlighted) and **Pay at centre** (clinic fee).
- **Pay now** opens `/book-consultation` with everything the patient gave in the chat already filled in, and opens
  Razorpay straight away. If the patient closes Razorpay, they see their details (locked, as on the page today) and
  can try again or choose "Book without paying" (pay at the centre).
- **Pay at centre** confirms the booking inside the chat ("Your appointment at BTM Layout on Tue 23 Dec is booked.
  Please pay ₹500 at the centre.").
- WhatsApp: the same end of booking sends a "Pay ₹400 now" link button (same page, same link) and a separate
  "Pay at centre" reply button. One reminder 2 hours later if the patient chose neither.
- Admin, Appointments shows where each chat booking stands: "Payment not chosen", "Pay at clinic",
  "Payment not completed", "Paid ₹400", "Refunded ₹400".

## Non-goals

- No payment for Treatment bookings or Online Consultation (no fee is set for them). They save and end as today.
- No new payment path: every rupee goes through the existing consultation payment code (`/v1/consultation/pay`,
  verify, webhook, refunds, reconciliation, CONSULTATION.md).
- No payment inside WhatsApp itself (Meta's India Payments API). A possible later upgrade, see Approaches.
- No reminders on the website chat (the visitor has no open conversation to write to).
- No change to the plain `/book-consultation` page for someone who did not come from a chat.

## Anti-goals (a failure even if it works)

- The patient's concern or any other health detail in a web address, an analytics event or a log line.
- A second booking or a second charge for one chat booking.
- A lost lead: a chat booking must still reach Admin, Appointments if the patient closes everything.
- Any change in behaviour while the `consultation_payments` flag is off. With it off, the chat and WhatsApp behave
  exactly as today.

## Constraints

- Keva-only code. The chat (`/v1/chat`, `lib/whatsapp-bot/{web,runner,flow,inbound,process}.ts`) and the
  consultation module are Keva's own (memory: keva-whatsapp-bot-keva-only; CONSULTATION.md). They stay out of the
  commerce engine. New hook lines in engine files carry the consultation marker comment and are listed in
  CONSULTATION.md.
- Flags are developer-only. Offers need `appointments` and `consultation_payments` on, Razorpay keys set, and valid
  fees in the `consultation` settings row. Otherwise no offer is made.
- No migration: the new state lives in `appointments.answers._consultation`, like the rest of the module.
- PostHog records page path and query string (`packages/storefront-kit/src/next/posthog.tsx`), and posthog-js puts
  `window.location.href` on every event. So the link's secret goes after `#`, and the page removes the `#…` from
  the address before it records anything.
- WhatsApp: one URL button per message (`cta_url`); reply buttons cannot open links. Free-form messages only within
  24 hours of the customer's last message.
- The WhatsApp Cloud API is not connected to Keva's number yet. The WhatsApp part is built and unit-tested now and
  goes live when the number is connected.

## Approaches considered

1. **Hand off to the booking page (chosen).** The chat saves the booking, then "Pay now" opens `/book-consultation`
   with the details filled in and Razorpay opening at once. One payment path for the website chat and WhatsApp
   (WhatsApp cannot open Razorpay itself, so it needs a page anyway). Reuses the page's tested retry, failure,
   release and refund handling. Costs one page load.
2. **Razorpay over the chat.** "Pay now" opens Razorpay on top of the chat panel. One page load fewer, but the chat
   would need its own copy of the page's failed/retried-payment handling, and WhatsApp would still need approach 1.
   Rejected: two builds.
3. **Razorpay Payment Links for WhatsApp.** No page, but the patient never sees their details, and a second payment
   path (new `payment_link.paid` webhook, its own reconciliation). Rejected.
4. **Pay inside WhatsApp (Meta Payments API, India).** Best for WhatsApp, but Keva must link Razorpay to its
   WhatsApp account and it is a separate code path. Later, if many people drop off at the link.

The user picked 1, with both payment choices kept and the discount highlighted.

## The design

### States (`answers._consultation.payment`)

| State | Meaning | Admin badge | Account page |
|---|---|---|---|
| `offered` (new) | Chat booking, the two buttons were shown, no choice yet | Payment not chosen | Not paid yet |
| `unpaid` | Pay at the centre (chat button, page button, or "Book without paying") | Pay at clinic (new label) | Pay at the clinic |
| `pending` | An order exists, payment not finished | Payment not completed | Pay at the clinic (as today) |
| `paid` / `refunded` | As today | As today | As today |

`ConsultationState` also gains `reminded?: true` (WhatsApp reminder sent). `stateOf` must parse both, because
`withState` writes back only the keys `stateOf` returned.

### The payment link

- `https://<BRAND_SITE_URL>/book-consultation#pay=<appointmentId>.<token>`.
- `token` = base64url(HMAC-SHA256(key, `<appointmentId>`)), with the key derived from the same server secret the
  chat state uses (`webChatSecret()`), under its own label. Nothing new stored; the reminder can rebuild the same
  link. Checked in constant time.
- A link opens a booking only if it is a chat booking (`source` `chatbot` or `whatsapp`) with a `_consultation` state.
- Expired once the booking's preferred date is before today (India time) and it is not paid: the page says
  "This link has expired" and shows the normal empty form.
- When the first order is made through a link, its payment row stores `sha256(token)` as `tokenHash`, so the
  existing retry and release paths accept the same token.

### API (Keva-only consultation module)

- `POST /v1/consultation/link` `{ appointmentId, token }` → `{ details: { name, phone, email, visitType, concern,
  location, preferredDate }, phoneLocked, payment, amount? }`. 404 for a bad token or a booking that is not a chat
  booking; 410 `expired`. Needs `appointments`. Rate limit 20/min. `phone` is the 10-digit national number.
  `phoneLocked` is true for a WhatsApp booking whose phone is known (WhatsApp proved it).
- `POST /v1/consultation/link/clinic` `{ appointmentId, token, details? }` → `{ ok: true }`. Pay at the centre:
  under the row lock, `offered` → `unpaid` (a `pending` booking also → `unpaid`, as release does); other states are
  left alone. With `details` (the page's form), the booking's details are updated first (same rules as pay below).
  Sends "booking received" once, except for a WhatsApp booking chosen from WhatsApp (the bot answers there).
  Needs `appointments`. Rate limit 20/min.
- `POST /v1/consultation/pay` with `appointmentId` + `token` and **no payment row yet**: if the token is the
  booking's link token and the booking is `offered` or `unpaid`, it is the first order for an existing chat
  booking. Update the booking from the form (name, email, visit type, concern, location, date; the phone too unless
  `phoneLocked`), create the order, set `pending`, insert the payment row with `tokenHash = sha256(token)`. Same
  checks as today otherwise (flag, keys, fees, 502 when the order fails, in which case nothing changes).
- Chat saves: when a save effect carries a payment offer (below) and offers are available, the booking is inserted
  with `_consultation: { payment: 'offered', sent: [] }` and `answers.visitType`, and the caller gets
  `{ appointmentId, token, clinicFee, onlineFee, location, preferredDate, concern }`.

### Which bookings get the buttons (flow data)

A save action in `brand/whatsapp/flow.json` may carry
`"payment": { "visitType": "<answerKey>", "skipIf": { "<answerKey>": ["<option id>", …] } }`.
The runner puts `payment: { visitType }` on the save effect unless an answer matches `skipIf`. Only
`consult_booked` gets it, with `skipIf: { "centre": ["online"] }` and `visitType: "consultType"`. Treatment bookings
have none. Validation: `visitType` and `skipIf` keys must be answer keys in the flow. The live menu must be reloaded
after the change (`pnpm --filter api whatsapp:flow …`).

### Website chat

- `POST /v1/chat` answers gain `offer?: { appointmentId, token, clinicFee, onlineFee, location, preferredDate,
  concern }` on the turn that saved an offered booking.
- The chat shows the menu's own thank-you messages as today, then an offer card in place of the usual end buttons:
  summary (concern · centre, date), a highlighted "Save ₹100 when you pay online" line, **Pay now ₹400 ~~₹500~~**
  (filled, brand colour) and **Pay at centre ₹500** (outline). Amounts come from the offer, never hard-coded.
- Pay now: full navigation to the link (so the page starts fresh and the chat closes).
- Pay at centre: `link/clinic`, then a local bubble "Your appointment at {centre} on {date} is booked. Please pay
  {clinic fee} at the centre." and the usual end buttons. If the call fails: an error line and the buttons stay.
- Copy in `apps/storefront/src/content/chatbot.ts`.

### Booking page, link mode

- On the first effect, read `#pay=<id>.<token>`, then remove the hash with `history.replaceState` before any
  analytics event.
- Call `link`. Paid already → the done screen. Expired or invalid → a notice and the normal form.
- Otherwise fill the form: name, phone (read-only when `phoneLocked`), email, visit type, concern, date, and the
  centre mapped to the page's clinic names (exact, then "Bangalore - X" / contains, else the stored name added as an
  extra option so it stays selectable). Hesarghatta is handled by that fallback (no change to the clinic list).
- When payments are on and the filled form is valid, open payment at once, as if "Pay now" were pressed (once per
  page load). Closing Razorpay leaves the existing "Try again" / "Book without paying" panel, with the details
  locked as today (`locked = !!session`). "Book without paying" there is the existing `release`, which turns the
  `pending` booking into `unpaid` and sends "booking received" once. The `/pay` retry branch and `release` do not
  change.
- Before any pay call (payments off, or the filled form not valid so nothing opened), the form is editable and
  "Book now, pay at the clinic" calls `link/clinic` with the form's details instead of `book`.
- Every pay call in link mode carries `{ appointmentId, token }`. Only the first order for a chat booking writes the
  form to the booking.

### WhatsApp

- In `process.ts`, after a save effect with an offer is inserted (offers available, booking not a repeat), queue two
  messages after the menu's own thank-you:
  1. `cta_url`: "Your appointment\n{concern} · {centre}\n{date}\n\n🏷 Save ₹100: pay ₹400 online instead of ₹500 at
     the centre" with button "Pay ₹400 now" → the link.
  2. Reply buttons: "Prefer to pay at the centre?" with one button "Pay at centre" (id `__clinic:<appointmentId>`).
- Before the runner, a reply id starting `__clinic:` is handled on its own: the booking must belong to this
  WhatsApp user. `offered`/`pending` → `unpaid` and the reply "Your appointment at {centre} on {date} is booked.
  Please pay ₹500 at the centre 🙏"; already `unpaid` → the same reply; `paid` → "Your payment is already received
  ✅". Anything else, or not theirs: the runner handles the message as today. The menu position does not change.
- Reminder job (every 5 minutes, advisory-locked like the others, needs `whatsapp_bot` and `consultation_payments`):
  WhatsApp bookings still `offered`, not `reminded`, made 2 to 22 hours ago, whose session's last inbound message is
  under 23 hours old: claim (`reminded: true`) under the row lock, then queue "Just a reminder: your appointment at
  {centre} on {date} is not confirmed yet." plus the same two messages, and send.
- "Payment received" after paying is the existing template (`consultation_payment_received`) to the phone, so it
  lands in the same chat once Meta approves it.
- WhatsApp texts live in the Keva consultation module (as the existing message texts do).

### Admin and account page

- `ConsultationBadge`: `offered` → "Payment not chosen" (draft style), `unpaid` → "Pay at clinic" (plain style).
- Account page: `offered` → "Not paid yet".
- `@store/storefront-kit` consultation types and API gain `link`, `linkClinic`, and `'offered'`.

### Docs

CONSULTATION.md (new routes, states, link, hooks), CHATBOT.md (offer card), brand/whatsapp/README.md (payment
config, reload), go-live checks extended: one website-chat payment, one WhatsApp link payment on Android and
iPhone inside WhatsApp's browser.

## Calls made after the builder check

- Details lock once Razorpay has opened (above), rather than re-writing the booking on every retry.
- The strikethrough and "Save ₹X" are hidden when the two fees are equal.
- The phone is locked only when the stored phone is a valid Indian mobile.
- A website-chat repeat booking (deduplicated within 10 minutes) gets no offer.
- Every amount in the WhatsApp and chat texts comes from the settings fees, never written into the text.

## Operational notes

- The API is on Render's free plan, which sleeps when idle: the reminder job runs only while the service is awake
  until the planned move to a paid plan before launch.
- `BRAND_SITE_URL` points at the staging storefront today, so links go there until it is switched at launch.

## Left to the builder

- Exact file split inside the module (a new `lib/consultation-offer.ts` is suggested for the pure link/offer rules
  and the WhatsApp texts).
- Visual details of the offer card within the chat's existing styles.
- Test layout, following the existing pure-function tests (`consultation.test.ts`, `web-chat.test.ts`,
  `whatsapp-bot-process.test.ts`).
