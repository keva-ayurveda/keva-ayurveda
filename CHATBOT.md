# Website chat (Keva-owned)

The website chat is a scripted booking flow, built in this repo's storefront only. It adds nothing to the
engine folders (`apps/api`, `apps/admin`, `packages/*`): a finished chat is saved through the engine's
public appointment route, so it lands in the same `appointments` table as the website's booking form and
shows up in **Admin → Appointments**, with the same notifications and WhatsApp confirmation.

Original plan (superseded where it mentions a separate Consultations table): `docs/plans/2026-12-06-chatbot.md`.

## Files

| Area | Files |
|---|---|
| Storefront | `apps/storefront/src/content/chatbot.ts`, `src/components/chat/*`, `src/lib/chatbot.ts`, `src/lib/chatbot.test.ts`, `src/lib/features.ts`, `src/lib/panel-events.ts` |

## How a chat is saved

`chat-provider.tsx` calls `storeApi.appointments.create(...)` (`POST /v1/appointments`) with:

| Appointment field | From the chat |
|---|---|
| `name`, `phone`, `email` | the answers, as typed (the API normalises the phone) |
| `topic` | the enquiry choice plus `(website chat)`, for example `Consultation (website chat)`, so staff can tell chat leads from form leads |
| `location` | the branch choice |
| `preferredDate` | the chosen day (today up to 60 days ahead, IST; the API accepts up to 90) |

If the API refuses a field (400 `{ error: 'invalid', fields: [...] }`), the chat goes back to that
question with its recheck message. Any other failure offers WhatsApp instead.

## Editing the chat

Everything the chat says, the branch list and the thank-you buttons are in
`apps/storefront/src/content/chatbot.ts`. A branch name may use letters, digits, spaces and
`- , . / & ( )`, 2 to 80 characters; the API's `location` field allows up to 120.

## Turning it on

The chat shows only when both are true:

1. the storefront has `NEXT_PUBLIC_BOOKINGS_ENABLED=true` and `NEXT_PUBLIC_API_URL` set (`BOOKINGS_ENABLED` in `src/lib/store.ts`);
2. the `appointments` feature flag is on (`GET /v1/features`; a developer flips it in the `feature_flags` table, see `docs/feature-flags.md`).

Otherwise the floating chat button opens WhatsApp as before.

## Tests

The storefront has no `test` script, so its chat tests run by hand, as the blog's do:

```bash
apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts
```
