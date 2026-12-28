# Swarnabindu dates (Keva-owned)

The Swarnabindu Prashana page (`/swarnabindu`) shows the year's dates and a poster. Keva staff edit both in the
admin under **Content > Swarnabindu**.

This is Keva's own feature, not part of the engine. Changes inside engine folders are marked
`swarnabindu (Keva-owned; see SWARNABINDU.md)`. Keep them when you merge the engine.

## How it works

- **Storage:** one row in the engine's `content_blocks` table, with key `swarnabindu` and type `custom`. No table or
  migration of its own. The data is `{ dates: ["2027-01-23", ...], poster: { url, jpegUrl?, alt, width, height } | null }`.
- **Admin:**
  - Staff pick dates; the month and weekday are worked out, so the table always matches the calendar.
  - The poster upload uses the product-image checks (resized to WebP, longest side at most 1600px) and goes into the
    `swarnabindu/` folder of the `product-media` bucket.
  - The upload also saves a JPEG copy (`swarnabindu/<uuid>.jpg`, quality 0.85, retried at 0.7 if over 5 MB) as
    `poster.jpegUrl`, because WhatsApp rejects WebP. `jpegUrl` is optional; posters saved before this have none.
  - A preview shows the table as the page will show it.
- **Rules the API enforces on save:**
  - at least one date and at most 40;
  - all dates in one year, no date twice, real dates only;
  - the poster must be uploaded through the admin.

  Dates are stored in calendar order, and every save is audited (`swarnabindu.update`).
- **Storefront:**
  - It reads `GET /v1/swarnabindu`.
  - Until something is saved, or if the API is down, it shows the dates and poster built into the site
    (`apps/storefront/src/content/swarnabindu.ts`, 2027 from Keva's poster).
  - A saved year without a poster keeps the built-in poster.
  - Changes show within about 10 minutes (cached like the policy pages).
- **"Enquire about dates" (WhatsApp).** The page has a button that opens the enquiry popup pre-filled with "Hello,
  please share the upcoming Swarnabindu Prashana dates." and sends a hidden tag `swarnabindu_dates`
  (`content/swarnabindu.ts`: `enquire`, `enquiryMessage`, `enquiryTag`). If the person deletes the text, the tag still goes.
  - The API accepts only that tag (anything else is 400 `fields:['tag']`) and saves it as `answers._tag`.
  - A tagged enquiry sends the `swarnabindu_dates` WhatsApp template (`lib/swarnabindu-notify.ts`,
    `notifySwarnabinduDates`) with the poster as an IMAGE header: the saved `jpegUrl`, else a saved .jpg/.png `url`,
    else the built-in `/swarnabindu/dates-2027.jpg` on `BRAND_SITE_URL`. WebP is never sent.
  - Same skip rules as `enquiry_received` (updates box unticked, STOP, unusable number, test mode): no message at all,
    and no fallback. If the send fails for any other reason (for example the template is not approved yet, error
    132001), the person gets `enquiry_received` instead. Logs carry the appointment id and error code only.
  - Before sending, the API checks the poster link (HEAD, 3 s, must answer 2xx with a JPEG or PNG) and sends
    `enquiry_received` instead if it cannot be fetched (log code `poster_unreachable`). Locally, with
    `BRAND_SITE_URL=http://localhost:3000`, that check can succeed from the API's own machine although Meta cannot
    reach localhost, so a local test cannot prove the poster send; the real check is the first send after deploy.
  - In the admin, Appointments > Enquiries shows a "Swarnabindu dates" badge (`EnquiryTagBadge.tsx`). The staff email
    is unchanged and does not show the tag.
- **Template.** `swarnabindu_dates` in `brand/whatsapp/templates.json` (utility, en_US, IMAGE header, sample
  `brand/whatsapp/samples/swarnabindu-dates.jpg`). The text has no year, so it is approved once and needs no change
  each year. Submit it with `scripts/whatsapp-templates.mjs --only swarnabindu_dates` (the sample upload needs
  `WHATSAPP_APP_ID`). Image-header support (`sendTemplate` `headerImage`, IMAGE headers in the script) comes from the
  engine branch `feature/whatsapp-image-header`; it arrives through `git fetch engine && git merge engine/main`.
- The "Homepage blocks" list in Content hides the `swarnabindu` row, so it is edited only in its own tab.

## Files

| Where | What |
|---|---|
| `apps/api/src/lib/swarnabindu.ts` | data rules (zod), reading a stored block |
| `apps/api/src/routes/swarnabindu.ts` | `GET /v1/swarnabindu`, `GET`/`PUT /v1/admin/swarnabindu` (content.read / content.publish) |
| `apps/api/src/swarnabindu.test.ts`, `src/swarnabindu-notify.test.ts` | tests |
| `apps/api/src/lib/swarnabindu-notify.ts` | the dates template send and its fallback |
| `apps/api/src/lib/appointments.ts` (`ENQUIRY_TAGS`), `routes/appointments.ts` | the `tag` field, saved as `answers._tag` |
| `apps/admin/src/pages/appointments/EnquiryTagBadge.tsx` | the "Swarnabindu dates" badge in Enquiries |
| `apps/storefront/src/lib/enquiry-popup.ts` (`openEnquiry`, `toEnquiryInput`, `EnquiryTag`), `src/components/enquiry/*` | the popup carries the tag |
| `brand/whatsapp/templates.json`, `brand/whatsapp/samples/swarnabindu-dates.jpg` | the template and its sample image |
| `apps/admin/src/pages/swarnabindu/SwarnabinduTab.tsx`, `apps/admin/src/lib/swarnabindu-api.ts` | the admin tab, queries, poster upload |
| `apps/storefront/src/lib/swarnabindu.ts` (+ test), `src/content/swarnabindu.ts`, `src/components/swarnabindu/swarnabindu-page.tsx`, `src/app/swarnabindu/page.tsx` | the page |
| `apps/storefront/public/swarnabindu/dates-2027.webp` | the built-in 2027 poster |
| `apps/storefront/public/swarnabindu/dates-2027.jpg` | the built-in 2027 poster as JPEG (sent on WhatsApp) |

## Hook lines in engine files (re-apply after a conflict)

| File | Hook |
|---|---|
| `apps/api/src/server.ts` | `import { swarnabinduRoutes } from './routes/swarnabindu';` and `await app.register(swarnabinduRoutes);` after the blog |
| `apps/admin/src/pages/Content.tsx` | the `SwarnabinduTab` import, the `'swarnabindu'` tab button, and the filter hiding the `swarnabindu` block from Homepage blocks |

## Each new year

Save the new dates and upload the new poster in Content > Swarnabindu (the JPEG copy is made automatically). Updating the built-in dates in
`content/swarnabindu.ts` is optional; they are only the fallback.
