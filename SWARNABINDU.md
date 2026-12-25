# Swarnabindu dates (Keva-owned)

The Swarnabindu Prashana page (`/swarnabindu`) shows the year's dates and a poster. Keva staff edit both in the
admin under **Content > Swarnabindu**.

This is Keva's own feature, not part of the engine. Changes inside engine folders are marked
`swarnabindu (Keva-owned; see SWARNABINDU.md)`. Keep them when you merge the engine.

## How it works

- **Storage:** one row in the engine's `content_blocks` table, with key `swarnabindu` and type `custom`. No table or
  migration of its own. The data is `{ dates: ["2027-01-23", ...], poster: { url, alt, width, height } | null }`.
- **Admin:**
  - Staff pick dates; the month and weekday are worked out, so the table always matches the calendar.
  - The poster upload uses the product-image checks (resized to WebP, longest side at most 1600px) and goes into the
    `swarnabindu/` folder of the `product-media` bucket.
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
- The "Homepage blocks" list in Content hides the `swarnabindu` row, so it is edited only in its own tab.

## Files

| Where | What |
|---|---|
| `apps/api/src/lib/swarnabindu.ts` | data rules (zod), reading a stored block |
| `apps/api/src/routes/swarnabindu.ts` | `GET /v1/swarnabindu`, `GET`/`PUT /v1/admin/swarnabindu` (content.read / content.publish) |
| `apps/api/src/swarnabindu.test.ts` | tests |
| `apps/admin/src/pages/swarnabindu/SwarnabinduTab.tsx`, `apps/admin/src/lib/swarnabindu-api.ts` | the admin tab, queries, poster upload |
| `apps/storefront/src/lib/swarnabindu.ts` (+ test), `src/content/swarnabindu.ts`, `src/components/swarnabindu/swarnabindu-page.tsx`, `src/app/swarnabindu/page.tsx` | the page |
| `apps/storefront/public/swarnabindu/dates-2027.webp` | the built-in 2027 poster |

## Hook lines in engine files (re-apply after a conflict)

| File | Hook |
|---|---|
| `apps/api/src/server.ts` | `import { swarnabinduRoutes } from './routes/swarnabindu';` and `await app.register(swarnabinduRoutes);` after the blog |
| `apps/admin/src/pages/Content.tsx` | the `SwarnabinduTab` import, the `'swarnabindu'` tab button, and the filter hiding the `swarnabindu` block from Homepage blocks |

## Each new year

Save the new dates and upload the new poster in Content > Swarnabindu. Updating the built-in dates in
`content/swarnabindu.ts` is optional; they are only the fallback.
