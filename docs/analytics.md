# Analytics (PostHog)

Every storefront event goes through `@store/analytics` (`ecommerce.*`, `engagement.*`,
`failures.*`). That package never loads a vendor SDK: the storefront mounts the PostHog loader
from the kit, and the API sends its own server-side copy of paid orders (`apps/api/src/lib/posthog.ts`).

## What a storefront needs

1. **Keys** (the `phc_` project key is public):

   | Variable | Where | Value |
   |---|---|---|
   | `NEXT_PUBLIC_POSTHOG_KEY` | storefront | project API key |
   | `NEXT_PUBLIC_POSTHOG_HOST` | storefront | ingest host of the project's region, e.g. `https://us.i.posthog.com` |
   | `NEXT_PUBLIC_POSTHOG_FORCE` | storefront, local only | `1` loads PostHog on localhost. Sends REAL events; unset it after checking |
   | `POSTHOG_KEY`, `POSTHOG_HOST` | API | same key and host |

2. **Consent and setup, once, in a client component in the root layout:**

   ```ts
   initAnalytics({ sensitiveCatalog: true /* health catalogues */, posthogCookieless: true });
   ```

   and a cookie banner that calls `setConsent({ analytics, ads })` with the stored choice on every
   page load and again when the visitor answers.

3. **The loader**, in the root layout:

   ```tsx
   import { PostHogAnalytics } from '@store/storefront-kit/posthog';
   <PostHogAnalytics posthogKey={...} host={...} siteUrl={site.url} cookieless getSupabase={loadSupabase} />
   ```

   It loads posthog-js when the browser is idle, only on `siteUrl`'s hostname (never on localhost
   or previews unless forced), sends one `$pageview` per route, records taps on WhatsApp / phone /
   email links as `contact_clicked` (placement from `data-analytics-placement`, else header /
   footer / section id), and identifies a signed-in customer by their opaque id after consent.

4. **Same-origin proxy** in `next.config`, so ad blockers don't drop the events:

   ```ts
   skipTrailingSlashRedirect: true,
   async rewrites() {
     return [
       { source: '/ingest/static/:path*', destination: `${ASSETS}/static/:path*` },
       { source: '/ingest/array/:path*', destination: `${ASSETS}/array/:path*` },
       { source: '/ingest/:path*', destination: `${INGEST}/:path*` },
     ];
   }
   ```

   `INGEST` is the normalised `NEXT_PUBLIC_POSTHOG_HOST`; `ASSETS` swaps `.i.` for `-assets.i.`
   (`us.i.posthog.com` → `us-assets.i.posthog.com`).

5. **PostHog project settings:** with `posthogCookieless`, switch on **Settings → Web analytics →
   Cookieless tracking**, or every event from a visitor who hasn't accepted is dropped. Set the
   project timezone to the store's (Asia/Kolkata) so daily charts match the store's days.

## Privacy defaults

- Autocapture and session replay are off; person profiles only for signed-in customers.
- Before consent (or after declining) with `posthogCookieless`: counted without cookies, by a daily
  server-side hash. Pageviews and same-day funnels work; cross-visit journeys and identification
  wait for consent.
- `sensitiveCatalog`: product titles, handles, ids and search terms never reach PostHog.
- Never sent: names, phone numbers, emails, addresses, what a visitor types into a form, the
  condition an appointment is for.

## Clinic and contact events

| Event | When |
|---|---|
| `contact_clicked` `{channel, placement}` | tap on a WhatsApp, phone or email link (automatic) |
| `appointment_form_opened` `{placement, form}` | a booking form or popup opens, the chat is opened for the first time, or an inline form's page is shown |
| `appointment_form_started` `{form}` | first field touched (the chat: first answer) |
| `appointment_requested` `{via, form, location?}` | request saved (`website`) or handed to WhatsApp (`whatsapp`) |
| `appointment_request_failed` `{reason, form}` | the API refused (`invalid`) or couldn't be reached (`unavailable`) |

`form` names the surface: the booking page, a popup, the chat, an inline form. Funnels break down on it.

## Service fees (a consultation, a course)

A fee paid for a service is not a shop purchase: these are PostHog-only and never reach GA4's or Meta's
purchase totals. `service` says what was paid for, `form` where, `value` the fee in rupees.

| Event | When |
|---|---|
| `service_payment_started` `{service, form, value}` | the gateway window is about to open (the order exists) |
| `service_payment_succeeded` `{service, form, value, verified}` | the gateway reported paid; `verified: false` = the server has not confirmed it yet (its webhook will) |
| `service_payment_failed` `{service, form, reason, value?}` | `declined`, `dismissed` (window closed), `unavailable` (window never opened), `create_failed` (the API could not make the order), `verify_failed` (the server refused the proof; staff check it) |
| `service_payment_skipped` `{service, form, reason}` | payment was on offer and did not happen: `pay_later` ("book without paying"), `payment_off`, `payment_unavailable`, `already_paid` |

## Other forms

For any form that is neither a booking nor a cart (a franchise application, a course enrolment dialog):

| Event | When |
|---|---|
| `form_opened` `{form, placement}` | the form is shown (`inline` = with its page) |
| `form_started` `{form}` | first field touched |
| `form_submitted` `{form, via, lead}` | sent; `lead: true` also fires GA4 `generate_lead` and Meta `Lead` |
| `form_failed` `{form, reason}` | `invalid` or `unavailable` |

## Failures

| Event | When |
|---|---|
| `api_request_failed` `{path, method, status, server_fault}` | a storefront API call came back non-2xx or never came back (from the kit's client) |
| `page_crashed` `{boundary, message, digest, path}` | a Next error boundary rendered (`app/error.tsx` = `route`, `app/global-error.tsx` = `global`) |
| `$exception` | an uncaught browser error (posthog-js `capture_exceptions`) |

## Server-side events (apps/api/src/lib/posthog.ts)

The copy of each funnel that does not depend on a browser tab. Names are distinct from the browser's so the two
never double-count in one insight; they share a key (`order_number`, `appointment_id`) to join on. Every property
is an identifier or a category: never a name, phone, email, topic or message. Sent with
`$process_person_profile: false`, so no person profiles are billed for them.

| Event | Distinct id | When |
|---|---|---|
| `order_confirmed` `{order_number, payment_method, value, guest}` | `order_<number>` | payment (or COD advance) confirmed: the authoritative sale |
| `payment_failed_server` `{order_number, error_*}` | `order_<number>` | Razorpay's `payment.failed` webhook |
| `api_error` `{route, method, status, kind, error_code, error_class}` | `api_<route>` | a 5xx, or a webhook that could not be processed |
| `appointment_created` `{appointment_id, kind, source, location, has_preferred_date, payment_state, via}` | `appointment_<id>` | a booking, enquiry or call-back saved from any channel: website forms (`via: form`, `book`, `pay`), the site's chat (`chat`), the WhatsApp menu (`whatsapp_bot`) |
| `appointment_status_changed` `{appointment_id, from_status, to_status, hours_to_action, …}` | `appointment_<id>` | staff confirmed, completed, no-showed or cancelled it (admin PATCH) |
| `appointment_payment_confirmed` / `_failed` / `_released` / `_refunded` `{appointment_id, value, currency}` | `appointment_<id>` | the consultation fee's lifecycle, from verify, the webhook and "book without paying" |

Because the appointment events share a distinct id, a PostHog funnel aggregated by `properties.appointment_id`
(saved → confirmed → completed) shows the clinic's half of the drop-off without any browser involved.

A client with its own paid services adds its own server events through `captureServerEvent()` (Keva's yoga
courses send `course_payment_confirmed` / `course_payment_failed`, keyed `enrolment_<id>`).

## The monitoring dashboard

`docs/posthog-dashboard.json` is the dashboard as code: the funnels and breakdowns above, in three sections (shop,
appointments, other journeys and site health). `scripts/posthog-dashboard.mjs` creates it in a project or updates
it in place, matching the dashboard and each insight by name; tiles made by hand are kept.

```sh
node scripts/posthog-dashboard.mjs --dry-run                  # validate the spec, print the plan
node --env-file=apps/api/.env scripts/posthog-dashboard.mjs   # create or update in PostHog
```

It needs `POSTHOG_PERSONAL_API_KEY` (PostHog → Settings → Personal API keys: scope it to the project, with
`insight:read`, `insight:write`, `dashboard:read`, `dashboard:write`) and `POSTHOG_PROJECT_ID`. Neither is a
deploy secret: keep them in the local `.env` only. The first run on a project lays the tiles out automatically;
drag them once in PostHog and later runs keep that layout (they update each insight's query and description, not
its position).

Reading it: each funnel's biggest step-to-step drop is the thing to fix; each "by reason" bar names why.
`order_confirmed` above `order_placed` means confirmations the browser lost (the table lists the orders);
`appointment_created` above `appointment_requested` means bookings arrived from channels other than the site.

Alerts: PostHog can email when a trend crosses a threshold (open an insight → Alerts). Worth setting on "Errors per
day" (any > 0), "Orders per day" (server line = 0 on a weekday) and "Appointment outcomes" (no_show rising).
