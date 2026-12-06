# Website chat (Keva-owned)

The website chat is a fixed-script widget on the storefront. Each finished chat is saved as a row in
the engine's existing `appointments` table, through the same `POST /v1/appointments` the booking form
uses, and shows in the admin under **Appointments** with the source "Website chat".

Plan: `docs/plans/2026-12-06-chatbot.md`.

## Chat-only files (storefront, never conflict with the engine)

`apps/storefront/src/content/chatbot.ts`, `src/components/chat/*`, `src/lib/chatbot.ts`,
`src/lib/chatbot.test.ts`, `src/lib/panel-events.ts`.

Storefront hooks: `<ChatProvider>` in `src/app/layout.tsx`, `<ChatLauncher />` in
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

## What the chat sends

| Chat answer | Request field |
|---|---|
| Consultation / Treatment / General Enquiry | `topic`, and `kind`: `appointment` for the first two, `enquiry` for the third |
| Centre | `location` |
| Date | `preferredDate` (the chat allows 7 to 60 days ahead; the API itself accepts today to 90) |
| Name, mobile, email | `name`, `phone`, `email` (left out when skipped) |
| — | `source: 'chatbot'` |

"Order Medicine Online" goes to `/shop` and saves nothing.

## Editing the chat

Everything the chat says, the centre list and the thank-you buttons are in
`apps/storefront/src/content/chatbot.ts`.

## Turning it on

The chat shows when the `appointments` feature flag is on (the same switch as the booking form).
Flags are developer-only: set `enabled` for the `appointments` key in the `feature_flags` table.
While it is off, the floating chat button opens WhatsApp as before.

After changing `packages/storefront-kit`, run `pnpm install` so the storefront picks up the files.

## Tests

`pnpm check` runs the API tests. The storefront has no `test` script, so its chat tests run by hand:

```bash
apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts
```

## Left over in the database

An earlier version of this branch created a `consultations` table and two enum types
(`consultation_enquiry_type`, `consultation_status`). Nothing uses them now. They can be dropped
once the client team agrees.
