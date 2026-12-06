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
| `appointment_form_opened` `{placement}` | a booking form or popup opens |
| `appointment_form_started` `{form}` | first field touched |
| `appointment_requested` `{via, form, location?}` | request saved (`website`) or handed to WhatsApp (`whatsapp`) |
| `appointment_request_failed` `{reason, form}` | the API refused (`invalid`) or couldn't be reached (`unavailable`) |
