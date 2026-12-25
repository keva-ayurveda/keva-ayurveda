# Storefront design system

What the storefront (`apps/storefront`) looks like today, written down so new pages match it. The
source of truth is `apps/storefront/src/app/globals.css` (`@theme` tokens) and the components in
`src/components/ui`. This file records the tokens and patterns found there on 6 Dec 2026 and used for
the blog pages. Change the CSS first, then this file.

The `ui-ux-pro-max` search for this product type ("ayurveda clinic healthcare wellness blog") suggests
a content-first pattern in an "Accessible & Ethical" style: high contrast, 16px+ text, clear focus
rings, 44px touch targets, reduced motion. Its colour and font suggestions (cyan, Lora/Raleway) are
**not** used: the site already has an identity, below.

## Colour (60 / 30 / 10, light theme only)

| Token | Value | Use |
|---|---|---|
| `ivory` | `#ecf4e8` | Page background (60%) |
| `cream` | `#e1efdb` | Tinted surface |
| `sage` | `#93da97` | Primary buttons, accents (30%) |
| `sage-100` | `#cbf3bb` | Soft fills, table headers, image placeholders |
| `mint` / `sand` | `#abe7b2` | Hover tint |
| `forest-900` | `#12281e` | Headings, strong text (10%) |
| `forest-950` / `ink` | `#0d1f17` | Body text on colour |
| `ink-soft` / `clay` | `#3f5547` | Secondary text (about 7:1 on ivory) |
| `gold-700` | `#3c6b22` | Eyebrows, links, list markers (about 5.6:1 on ivory; AA) |
| `gold-500` | `#5e8f36` | Focus ring, link underline. Not for small text |

Cards are `bg-white/75` with `border-forest-900/10`. Section bands alternate ivory and `bg-sage/25`.
shadcn tokens (`--primary`, `--muted`, `--ring`…) are mapped onto this palette at the end of `globals.css`.

## Type

- Headings: **Outfit** (`font-display`), weight 500–600, tight tracking (`-0.03em`).
- Body: **Work Sans** (`font-sans`), 16px minimum; `leading-relaxed`.
- Eyebrow: `text-xs font-medium uppercase tracking-[0.22em] text-gold-700`.
- Page title: `text-4xl sm:text-6xl font-semibold text-forest-900` (article title: `text-3xl sm:text-4xl lg:text-5xl`).
- Long-form body (`components/blog/post-body.tsx`): 17px / 1.75 on phones, 18px / 1.8 from `sm`, in a
  `max-w-3xl` column (about 70 characters).

## Shape, depth, motion

- Radius: cards `rounded-[1.75rem]` or `rounded-3xl`; buttons and chips `rounded-full`; `--radius: 1rem`.
- Shadows: `shadow-soft` at rest, `shadow-lift` on hover.
- Hover: lift `-translate-y-1` and border `sage/60`, 300–500ms, `ease-premium`. No hover effect may move layout.
- `prefers-reduced-motion` turns off entrance animations and shortens transitions (`globals.css`); hover
  lifts also carry `motion-reduce:` classes.
- Focus: global `:focus-visible` outline, 2px `gold-500`, offset 3px. Cards whose whole surface is a link
  show the ring on the card (`has-[[data-card-link]:focus-visible]:outline-*`).

## Layout

- `Container`: `max-w-7xl px-4 sm:px-6 lg:px-10`. Reading pages narrow it (`max-w-3xl`, `max-w-4xl`).
- Section spacing: `py-14 sm:py-20`; page intro `pt-12 sm:pt-16 lg:pt-20`.
- Grids: 1 column on phones, 2 from `sm`, 3 from `lg` (4 from `xl` for short rows such as related posts).

## Components to reuse

| Need | Use |
|---|---|
| Call to action | `ui/cta-link.tsx` (`primary`, `outline`); 48px high |
| Section heading | `ui/section-heading.tsx` |
| Breadcrumb | `store/catalog/breadcrumbs.tsx` |
| Empty state | `EmptyState` in `store/catalog/product-grid.tsx` |
| Pagination | `ui/pagination.tsx` (shadcn), styled in `blog/blog-pagination.tsx` |
| Treatment listing page (jump list + one card per anchor) | `treatments/treatment-hub.tsx`, content in `content/treatments/` |
| Treatment page, `/treatment/<id>` (photo banner with a dark panel over its lower edge, section bar, description, icon-card grids, side list of the other treatments) | `treatments/treatment-page.tsx`, shared pieces in `treatments/treatment-parts.tsx`; banner photo from `public/treatments/hero/<id>.webp` when present |
| Information page moved from WordPress (banner, open sections, logo tiles, enquiry form) | `insurance/insurance-page.tsx`, content in `content/insurance.ts`, head tags via `lib/page-seo.ts` |
| Disease page, `/diseases/<slug>` (banner with the booking form, numbers, then blocks with a centred title and rule, the dark booking card, related diseases as link cards). Blocks follow one fixed order and one layout per kind, and no two neighbours share a layout: symptoms as line-icon rows, Panchakarma as icon + name + line, external therapies as numbered steps, medicines as tick tiles, home remedies as centred cards, plain lists as two-column bullets, joined sections (diet include / avoid) as panels, text-only blocks alternating plain text and a soft panel; tables stay tables | order and layout choice in `lib/disease-layout.ts` (tested), drawing in `diseases/disease-landing.tsx`, icons from `pickIcons` in `treatments/treatment-parts.tsx`, table from `ui/table.tsx` |
| Disease list pages (`/diseases`, `/additional-specialities`): banner, intro, a card per disease with an anchor id | `diseases/disease-index.tsx` |
| Blog card, body, closing band | `blog/post-card.tsx`, `blog/post-body.tsx`, `blog/consult-cta.tsx` |
| Yoga pages (`/yoga`, `/yoga/courses`, `/yoga/courses/<slug>`): the treatment page's photo banner with the dark panel (85% forest, so white text keeps 4.5:1 over sky or page) and an optional facts strip in the speciality pages' style; category and step icon cards; closing band | `yoga/yoga-hero.tsx`, icons in `yoga/yoga-icons.ts` (`categoryIcon`, a fixed map per category slug), `TreatmentIcon` and `TreatmentCta` from `treatments/treatment-parts.tsx` |

New primitives come from shadcn (`npx shadcn@latest add <name>`, style `base-nova`), then take the tokens above.

## Rules

- Icons: `lucide-react` only, stroke 1.5–1.75. No emoji as icons.
- Touch targets: 44px or more (pagination links are `size-11`).
- Images: always reserve space, with `width`/`height` or a fixed `aspect-*` box and `fill`.
- Text contrast: 4.5:1 or better. Use `ink-soft`, `forest-900` or `gold-700` for text; not `sage` or `gold-500`.
- Links inside prose are underlined as well as coloured.
- Tables in prose scroll sideways inside their own box on narrow screens; the page never scrolls sideways.

## Yoga pages (`/yoga`, `/yoga/courses`, `/yoga/courses/<slug>`)

Built from the tokens above; the `ui-ux-pro-max` search for "yoga therapy courses catalogue lesson player healthcare wellness" gave the same
"Accessible & Ethical" style and checklist, and its palette and fonts were again not used. Patterns added:

- **Banner** (`components/yoga/yoga-hero.tsx`): `public/images/store/yoga-hero.webp` (1600×1067, `sizes="100vw"`) in a box of fixed height,
  breadcrumb trail over a dark wash at its top, the `h1` panel over its lower edge, facts strip below (number of courses and concerns on `/yoga`;
  length, price, "Delivered by Aureva Yoga" on a course). Same photo on all three pages until the clinic supplies others.
- **Hub order** (`/yoga`): banner (a low, full-width panel: words left, button right; no facts strip) → "What are you working on?" (one-line
  heading, compact white concern tiles with `TreatmentIcon`, each linking to `/yoga/courses#category-<slug>`) → light `sage/25` band "Your
  therapist" (portrait in a white-framed rounded card over a soft green block, as tall as the text beside it, with the `therapist.badge` card on its corner; name on one line, two ruled lists from `therapist.groups`) → "How it works"
  over `yoga-parallax.webp` held in place with `bg-fixed` under an 80% `ivory` wash with dark text, like the home page sections (a simple parallax that scrolls normally under
  reduced motion), four white step cards → sage band "Safe, every step": one wide white card, `yoga-safety.webp` on the left half and Aureva Yoga's lines (`safety`) as a ticked, ruled list on the right → questions (`yogaFaqs`, shown with the shared `FaqList`) →
  `TreatmentCta`. Yoga icons use `TreatmentIcon` with `plain` (the line drawing alone, no dot and no filled circle).
- **Catalogue** (`components/yoga/course-search.tsx`): one folding section per concern (shadcn `Accordion`, several may be open): `TreatmentIcon`,
  concern name in `gold-700`, "N live · N coming soon". The first section starts open, or the one named in the address; a search opens
  every match.
- **Course card** (`components/yoga/course-card.tsx`): live courses only: a small rounded card (`gap-4` between cards) with `TreatmentIcon`,
  title, subtitle in `gold-700`, two lines of description, then the price with the length under it on the left and "View course" on the right; one link via `data-card-link`. Courses
  that are coming soon are plain rows under the cards (name and a "Coming soon" pill, no link, no price). The banner panel is a compact
  `max-w-2xl` box over the lower left of the photo; the facts strip is used on course pages only.
- **Course page**: on the left "What is <course>?", "This course is for you if…" (ticks), "Please consult your doctor first if…" (a bordered
  note with the standing disclaimer), "What you get" and "How access works"; the words come from `content/yoga-course-details.ts`, taken from
  Aureva Yoga's course pages, and a course without an entry shows only its description. The enrol panel (price, then `CourseAccess`) is on the
  right, sticky from `lg`; below the text on phones, reachable from the banner's "Enrol in this course" link (`#enrol`).
- **Search box** (`components/yoga/course-search.tsx`): visible label, 48px pill input (shadcn `Input`), result count in a polite live region; the text
  stays in component state, never in the URL or analytics.
- **FAQ**: shadcn `Accordion` (Base UI), 56px trigger rows. The FAQPage JSON-LD is built from the same array the page prints.
- shadcn `Badge` carries `"use client"` (it calls a hook), so it can be used from server pages.

## Doctor pages (`/doctors/<slug>`)

Built from the tokens above. A doctor with a long profile (`content/doctor-profiles.ts`) gets these sections under the photo and introduction, each
with one fixed layout on every doctor's page (`components/doctors/doctor-profile.tsx`); the background alternates so neighbours never look alike:

- **Qualifications and awards**: a light card with small gold labels beside a dark forest card (awards); one full-width card when there are no awards.
- **Areas of expertise**: one white card per group with a line drawing (`pickIcons`), a line of text and a ticked list.
- **Treatment approach**: numbered steps under a gold rule. **Why consult**: text left, ticked tiles right. **Reviews**: quote cards.
- **Where to consult**: clinic pins and short facts in one soft-green card. **Questions**: `FaqList`, numbered. **Booking**: the dark band with
  "Book now" and the call button. Physician and FAQPage JSON-LD come from `lib/doctor-seo.ts`, built from the same arrays the page prints.

## Spotlight page (`/about-us`, menu name "Spotlight")

The page is the About Us page as before; only the journey section changed (22 Dec 2026). Words and years come from Keva's feedback
document and are kept in `content/spotlight.ts`.

- **Journey, year by year** (`components/spotlight/growth-journey.tsx`): one straight line with a stop per year (icon in a circle), dashed
  and faint until the scroll reaches it, then solid `forest-900` with `sage` stops. From `lg` the line is in the middle and the years sit on
  alternate sides of it (left-side years right-align their numeral and title); below `lg` the line is on the left. A year is its numeral,
  title, tag and its points as small `ivory` cards that slide in from that year's side one after another, plus an optional photo with a
  `sage` offset block. Nothing is pinned.

A year's photo is optional (`image` on the year); add one only when it is known to belong to that year.
