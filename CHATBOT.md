# Website chat (Keva-owned)

Since 14 Dec 2026 the website chat runs **Keva's WhatsApp menu** (`brand/whatsapp/flow.json`, settings key
`whatsapp_bot`), so the website and WhatsApp ask the same questions: Consultation, Treatments, Order Medicines
Online, General Enquiry, Insurance and Franchise Enquiry. Edit the menu once and both channels change
(`pnpm --filter api whatsapp:flow /abs/path/brand/whatsapp/flow.json`, see `brand/whatsapp/README.md`).

The API runs the menu for the website at `POST /v1/chat` (`apps/api/src/routes/chat.ts`,
`apps/api/src/lib/whatsapp-bot/web.ts`, Keva-only like the rest of the typed-answer bot code). The conversation
lives in the browser as a signed token. WhatsApp knows who is writing, the website does not: when the menu would
save a booking or enquiry, the chat asks for name, mobile and optional email first, then saves it to
`appointments` with source `chatbot` and every answer (Admin → Appointments, "Website chat"). Later bookings in
the same chat reuse those details.

Differences from WhatsApp: a hand-off shows the "chat with us on WhatsApp" link (the site's own WhatsApp link
while the menu still has the placeholder number); a picture or clip the menu does not have yet is skipped together with its caption (Skin Care and Weight
Management intros come back once Keva's files are uploaded, see `brand/whatsapp/README.md`); links to
kevaayurveda.com open as paths on the current site; "Order Medicines Online" also offers "Shop online instead"
(`shortcuts` in `content/chatbot.ts`). Dates follow the menu (next 5 days), not the old 7-to-60-day window.

Original fixed-script plan: `docs/plans/2026-12-06-chatbot.md` (superseded).

## Chat-only files (storefront, never conflict with the engine)

API (Keva-only, keep on engine merges): `apps/api/src/routes/chat.ts`, `apps/api/src/lib/whatsapp-bot/web.ts`,
`apps/api/src/web-chat.test.ts`, one `register(chatRoutes)` line in `apps/api/src/index.ts`, and `choicesOf` /
`Choice` exported from `apps/api/src/lib/whatsapp-bot/runner.ts`.

Storefront: `apps/storefront/src/content/chatbot.ts`, `src/components/chat/*`, `src/lib/chatbot.ts`,
`src/lib/chatbot.test.ts`, `src/lib/panel-events.ts`.

Storefront hooks: `<ChatProvider>` in `src/app/layout.tsx` (keep `<SiteAnalytics />` after the page there, see
`CONSULTATION.md`), `<ChatLauncher />` in
`src/components/layout/floating-actions.tsx`, and the `panel-events` calls in
`src/components/layout/booking-popup.tsx` (the booking popup and the chat close each other).

## Engine files changed here (approved exception, 7 Dec 2026)

The repo rule is that engine folders are edited in the engine and pulled in. The search and the
chatbot source were added here directly at the client team's request. **Port these to the
commerce engine**, or re-apply them after an engine merge conflict.

| File | Change |
|---|---|
| `apps/api/src/lib/appointments.ts` | `'chatbot'` in `APPOINTMENT_SOURCES`; `WEBSITE_APPOINTMENT_SOURCES`, `WEBSITE_APPOINTMENT_KINDS`; optional `source` (default `website`) and `kind` (default `appointment`) in `websiteAppointmentSchema`; the admin search helpers `parseAppointmentSearch`, `likePattern`, `APPOINTMENT_SEARCH_MAX` |
| `apps/api/src/routes/appointments.ts` | the insert stores the request's `kind` and `source` |
| `apps/api/src/routes/admin-appointments.ts` | optional `q` on `GET /v1/admin/appointments`: digits search the phone, text searches name, email, location and topic |
| `apps/api/src/lib/activity.ts` | bell text says "Website chat" for a `chatbot` row |
| `apps/api/src/appointments.test.ts` | tests for the above |
| `packages/db/src/schema.ts` | comment on `appointments.source` only; the column is plain text, so no migration |
| `packages/storefront-kit/src/api.ts` | optional `source` and `kind` on `AppointmentRequest` |
| `apps/admin/src/lib/api.ts` | `'chatbot'` in `AdminAppointment.source` |
| `apps/admin/src/lib/queries.ts` | `useAppointments` takes `q`, refetches every 30 seconds while the tab is visible and keeps the previous rows on screen |
| `apps/admin/src/pages/Appointments.tsx` | search box (kept in the URL as `q`), "Website chat" source label, empty state for a search |

## What the chat saves

The same columns as a WhatsApp booking (`draftFromSave`): `kind`, `topic`, `location`, `preferredDate`,
`heardFrom` from the menu's `save` action, `answers` with every answer, plus `name`, `phone`, `email` from the
details form and `source: 'chatbot'`. A repeat of the same booking from the same mobile within 10 minutes is not
saved twice. `web-chat.test.ts` plays the same taps through WhatsApp and the website and checks both save the same.

## Paying for a consultation booked in the chat (20 Dec 2026)

When online consultation payment is on (see `CONSULTATION.md`, "Paying for a chat booking"), `POST /v1/chat` answers
the turn that saved a consultation booking with `offer` (`appointmentId`, `token`, `clinicFee`, `onlineFee`,
`location`, `preferredDate`, `concern`, and `thanks`: the menu's thank-you messages; amounts in paise). That turn's
`messages` leave the thank-you out: the chat shows an offer card in place of the usual end buttons (`PayOffer` in
`src/components/chat/chat-step.tsx`), and the thank-you follows the visitor's choice:

- what was booked (concern · centre, date as "Wed, 23 Dec");
- "Save ₹100 when you pay online" when the online fee is lower (hidden when the fees are equal);
- **Pay now ₹400 ~~₹500~~**: a full page load of `/book-consultation#pay=<id>.<token>`, so the booking page starts
  fresh, filled in, with the payment window opening. On the booking page already, it reloads;
- **Pay at centre ₹500**: `POST /v1/consultation/link/clinic`, then the chat's own message "Your appointment at
  {centre} on {date} is booked. Please pay {fee} at the centre." (or "Your payment is already received ✅" when the
  booking was paid meanwhile, in another tab), then the menu's thank-you, then the usual end buttons. If the call
  fails, an error line shows and the buttons stay.

After Pay at centre (not when the booking turns out paid already) the chat asks "One last thing 🙂 How did you hear
about us?" with the four answers as buttons, above the usual end buttons. It is optional: a tap adds the visitor's
answer and "Thanks for letting us know.", and saves it (`POST /v1/consultation/heard`) in the background. A booking saved
with no offer (an online consultation, payment off) asks the same question straight after the thank-you: the chat
answer carries `ask` (`appointmentId`, `token`). Neither channel asks it before the booking (`askAfterBooking`, see
`brand/whatsapp/README.md`); Treatments still ask it in place.

After Pay now, the booking page shows the same thank-you on its done screen once the payment goes through (or after
"Book now, pay at the clinic" there). A save the menu offers payment for but that gets no offer (online payment off, a
repeat booking) shows its thank-you in `messages` as before.

Going back to the menu without choosing keeps the offer; it shows again at the next end of the chat. Restarting the
chat forgets it (the booking stays "Payment not chosen" in the admin). The card's words are under `offer` in
`content/chatbot.ts`; the amounts always come from the API.

## Editing the chat

The questions and answers: `brand/whatsapp/flow.json`, then load it (above). The website's own words (panel
labels, the details form, error lines, thank-you buttons, shortcuts): `apps/storefront/src/content/chatbot.ts`.

## Turning it on

The chat shows when the `appointments` feature flag is on (the same switch as the booking form) and a menu is
stored (`POST /v1/chat` answers 404 `no_menu` without one). The WhatsApp Cloud API is not needed.
Flags are developer-only: set `enabled` for the `appointments` key in the `feature_flags` table.
While it is off, the floating chat button opens WhatsApp as before.

After changing `packages/storefront-kit`, run `pnpm install` so the storefront picks up the files.

## Tests

`pnpm check` runs the API tests. The storefront has no `test` script, so its chat tests run by hand, from the
storefront folder (from the repo root the `@/` imports do not resolve):

```bash
cd apps/storefront && ../api/node_modules/.bin/tsx --test src/lib/*.test.ts
```

## Left over in the database

An earlier version of this branch created a `consultations` table and two enum types
(`consultation_enquiry_type`, `consultation_status`). Nothing uses them now. They can be dropped
once the client team agrees.
