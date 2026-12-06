# Plan: move the Keva blog from WordPress to this platform

Status: proposal, revised 6 Dec 2026. Nothing is built yet.

## Decisions so far

- **Build everything in this repo** (Keva decision, 6 Dec). The blog is not a feature other stores
  need, so it is not built in the shared engine first. See "Engine folders" below for the cost.
- **One launch** (Keva decision, 6 Dec). On launch day the new server takes over, every post moves
  to `/blog/<slug>`, and every old URL 301s to it. The content does not change. See "Launch safeguards".
- **Content flow** (Keva decision, 6 Dec):
  - Posts are written in admin and stored in the database.
  - The storefront has one post template.
  - Opening `/blog/<slug>` fetches that post from the API and renders it in the template.
  - WordPress posts are imported into the same tables once, then edited only in admin.
- **New URLs** (Keva decision, 6 Dec):
  - `/blog` lists 12 posts with pagination below. Later pages are `/blog?page=2`; there is no
    `/blog/2` or `/blog/page/2` page.
  - Each post is at `/blog/<slug>`. There is no date in the URL and no trailing `/`.
  - Every old URL gets a 301 to its new URL, listed in one redirect file.
- **Category pages are kept** (changed 6 Dec, to follow the platform plan's SEO section, 05 "URL
  mapping": the live site has these pages). Each of the 14 categories keeps its WordPress path,
  `/category/<slug>`, listing its posts newest first with the same pagination as `/blog`. The page's
  intro is the category's description, written in admin (Blog → Categories); WordPress has none today,
  so the pages start without one. Categories are also used to choose related posts. No label is shown
  on posts or cards (Keva decision, 6 Dec; revisit in the blog redesign).
- **Keep all 14 categories that have posts, unchanged.** No merging or renaming.
- **Author is always "KevaTeam"** (Keva decision, 6 Dec). It is a constant in the storefront config
  (`apps/storefront/src/content/site.ts`): no database column, no admin setting. This matches
  WordPress today: no visible byline, no photo, no credentials; the name appears only in the schema
  (`Person`, "KevaTeam").
- **Tables for posts, categories and tags** (Keva decision, 6 Dec). Each post links to any number of
  categories and tags. As on WordPress today, the template writes them into each post's `Article`
  schema: tags as `keywords`, categories as `articleSection`. There are no tag pages.
- **The whole site moves to Next on launch day** (Keva decision, 6 Dec), not only the blog.
- **No tag pages.** Search Console shows 15 clicks in 3 months across all 223 tag pages. Each old
  `/tag/<slug>/` URL 301s to the category most of that tag's posts share (worked out by the API from
  the database; Uncategorized is never chosen, and /blog is the fallback). A tag that never existed is
  410 Gone. The 05 plan sends only tags with clicks or links to a page and the rest to 410; without
  per-tag Search Console data every known tag redirects, which loses nothing.
- **Author archives** (`/author/kevateam/`, `/author/admin/`) 301 to `/about-us` (05 plan).

## Launch safeguards

**Baseline.** Search brings about 64 clicks a day (last 3 months). Blog posts bring 65% of them,
about 42 a day. 86 posts get 10 or more clicks a quarter.

**What changes on launch day.**

- **Server**: WordPress → Next.js with the API and database.
- **Post URLs**: for example
  `/2026/10/03/ayurvedic-remedy-for-fatty-liver-reversal-a-doctors-guide/` →
  `/blog/ayurvedic-remedy-for-fatty-liver-reversal-a-doctors-guide`, by a single 301.
- **Content**: does not change.

A one-hop 301 is the standard way to move a page, and Google carries its ranking across. Some
movement while Google re-crawls (usually 2–6 weeks) is normal.

The safeguards make sure nothing *else* changes by accident, and that any problem is caught within
days.

### 1. Same page, new address (parity check)

The new template builds the HTML that Google reads (title, description, schema). So "same content"
must cover that HTML too, not only the visible text.

`tooling/seo-parity` compares all 195 posts, WordPress vs staging, before launch:

| Item | Must match WordPress |
|---|---|
| `<title>` | exact Yoast title, e.g. `… - Keva Ayurveda` (imported into `seoTitle`) |
| Meta description | exact Yoast description (imported into `seoDescription`) |
| H1 and body text | same words, same headings (H2/H3), same tables (word count within 2%) |
| Images | same images (re-hosted), with alt text |
| Published date | same `article:published_time` and schema date |
| Structured data | same types: `Article`, `BreadcrumbList`, `WebPage`, `Organization`, `Person` (author) |
| `Article.keywords` | same list as WordPress: the post's tags, in the same order |
| `Article.articleSection` | same list as WordPress: the post's categories |
| Empty cases | no tags → no `keywords` field; only category *Uncategorized* → no `articleSection` field. For example, the fatty liver post has neither. |
| Open Graph | same title and description (WhatsApp and Facebook previews) |
| Indexing | no `noindex`; `robots.txt` allows everything |

Two items change by design:

- **Canonical** becomes `https://www.kevaayurveda.com/blog/<slug>`.
- **Internal links** inside posts point to `/blog/<slug>` directly, not to a redirect.

Launch only when the check reports zero differences.

**Speed.** Post pages are rendered on the server and cached (see Storefront). They must be as fast
as WordPress or faster. Check Core Web Vitals (LCP, CLS, INP) on the 10 top posts before launch.

### 2. Every old URL lands in one hop (URL checker)

`tooling/check-redirects` requests every URL Google knows:

- the 192 indexed post URLs, with and without the trailing `/`;
- the 21 renamed-post URLs;
- `/blogs/`, `/blogs/<n>/`, and the tag, category and author URLs.

Each must give **exactly one 301 to a 200 page**: no chains, no 302s, no 404s. The 86 top posts are
tested first. It runs against staging before launch and against production right after.

### 3. Tell Google straight away

On launch day:

- Submit the new `sitemap.xml` (it lists `/blog` and every `/blog/<slug>`).
- Request indexing in URL Inspection for the top 10 posts.

**Keep the old URLs in a second sitemap for 4 weeks.** Google re-crawls those URLs sooner, sees the
301s, and moves them faster. This is a standard step when moving pages.

### 4. Watch daily for 4 weeks

| Signal | Where | Action if |
|---|---|---|
| Clicks to blog posts vs the same weekdays before | Performance, filtered by page | Down more than 20% for 7 days in a row → investigate. Down more than 30% for 14 days → consider rollback. |
| 404s on post URLs | Pages report, Crawl stats | Any → fix the same day |
| `/blog/` URLs being indexed; old URLs moving to "Page with redirect" | Pages report | Not moving after 2 weeks → check canonicals and the sitemap |
| Average position of the top 25 posts | Performance | Drop of more than 3 places for a week → compare that page with its WordPress snapshot |

Seasonality is real: winter posts such as curd and honey rise now. So compare the same posts on
the same weekdays against the 3-month baseline exported on 6 Dec.

### 5. Rollback

- Keep WordPress running on a private hostname for 60 days.
- Lower the `www` DNS TTL to 5 minutes a week before launch.
- Rolling back means pointing `www` at WordPress again; it takes minutes.

### 6. The rest of the site moves the same day

The whole of `www` moves to Next on launch day. The 51 non-blog pages that Google has indexed bring
34% of search clicks: home (1,130), Balkatmane retreat (191), franchise (130) and others. So the
checks above cover **every URL Google knows**, not only the blog:

- **URL checker.**
  - The input is the full Search Console list: 531 indexed, plus every page with impressions in the
    last 3 months.
  - Each URL must return 200 at a matching Next page, or give one 301 to its replacement.
  - The non-blog redirects go in the same `redirects.json`.
- **Parity check.** It also runs on the non-blog pages that have a direct replacement: title,
  description, H1 and schema.
- **Launch gate.** The site launches only when every one of the 51 pages has a 200 or a 301
  target. That mapping is part of the wider site build, but this checker is the gate.

## Goal

- `/blog` lists posts, 12 per page, with pagination below.
- Clicking a post opens `/blog/<slug>`, with related posts below it.
- Every old WordPress blog URL redirects (301) to its new URL.
- Admin gets a **Blog** section: posts list, post editor (category picker plus "new category"), and a
  categories screen.
- All 195 posts, their categories and images are imported.
- Every post shows the same author, KevaTeam.
- Each post has categories and tags, chosen in admin, where new ones can also be created.

## What exists today

**WordPress.** The public REST API (`/wp-json/wp/v2/...`) is open, so no WordPress login is needed
to export. All of `www.kevaayurveda.com` is WordPress behind Cloudflare, including the home page.

| | |
|---|---|
| Posts | 195 published, all by one author. New posts are still added almost daily. |
| Categories | 17 in total. 14 have posts; *CCTV Security*, *Business Security* and *Buying Guides* have none. Flat, no parents. 118 posts have more than one category. |
| Tags | 223 in total, 219 used. 205 of them are on a single post. |
| Images | 194 featured images, 5 images inside post bodies |
| Body HTML | Gutenberg blocks; 39 posts contain tables; 1 contains a `<script>` |
| SEO | Yoast title, description, canonical per post |
| Sitemaps submitted to Google | posts 195, pages 54, categories 14, tags 219, authors 2 |

**URLs on the live site.** Every URL ends in `/`.

| URL | What it is |
|---|---|
| `/<yyyy>/<mm>/<dd>/<slug>/` | A post; its canonical is itself |
| `/blogs/` | The post list, linked from the home page. Shows 12 posts with a "load more" button. |
| `/blogs/2/` … | Later list pages, linked from `/blogs/` |
| `/category/<slug>/` | Category archive. Exists and is in the sitemap, but the main site does not link to it. |
| `/tag/<slug>/` | Tag archive |
| `/author/<name>/` | Author archive |

**This repo.**

- The engine already has articles in the `pages` table (`type = 'article'`).
- It also has `GET /v1/articles` and `GET /v1/articles/:slug`, admin page CRUD, and `journal.list/get` in
  storefront-kit.
- The admin has `RichTextEditor.tsx` and `MediaManager.tsx`.
- The WooCommerce importer (`packages/db/src/woocommerce/`) has a reusable HTML sanitiser and a
  dry-run → review → apply workflow.

## URLs on the new site

Two routes:

| Route in `apps/storefront/src/app` | URL |
|---|---|
| `blog/page.tsx` | `/blog` shows the 12 newest posts with numbered pagination below. Page 2 is `/blog?page=2`, and so on. |
| `blog/[slug]/page.tsx` | `/blog/constipation-or-ibs-a-guide-before-choosing-ayurvedic-care-in-bangalore` |

- **Pagination** is a query parameter, not a path, so `/blog/2` and `/blog/page/2` do not exist. Old WordPress list URLs (`/blogs/2/`) redirect to `/blog`. A page
  number past the last page, or one that is not a number, redirects to `/blog`.
- **Slugs** stay exactly as in WordPress (all 195 are unique), so every old post maps to exactly one
  new URL.
- **Post pages** carry categories and tags in the schema, exactly as WordPress does today. Visible
  labels match whatever the WordPress post shows, and the parity check enforces this. Category pages
  exist (`/category/<slug>`); there are no tag or author pages.
- **No trailing `/`** on any new URL.

**Slug after publishing.** Once a post is published, changing its slug would break its URL. For now,
admin locks the slug of a published post (see "Later" below).

**SEO details**

- **Canonicals.** Each post's canonical is `/blog/<slug>`. `/blog?page=2` and later pages have their
  own canonical, so Google can reach older posts through them.
- **Structured data.** Same as WordPress today: `Article` (author `Person` "KevaTeam", `keywords` =
  tags, `articleSection` = categories), `WebPage`,
  `BreadcrumbList` (Home › post), `Organization`.
- **Sitemap.** `sitemap.xml` lists `/blog` and every post. On launch day, submit it in Search Console
  so Google re-crawls the moved posts quickly.
- **Internal links.** Links inside imported post bodies that point to old post URLs are rewritten to
  `/blog/<slug>`, so the site never links to a redirect.
- **Ranking impact.** Moving all 192 indexed posts to new URLs is safe with 301s. Google moves each
  post's ranking to its new URL, but expect some movement for a few weeks while it re-crawls.

## Redirects

### The redirect file

`apps/storefront/src/content/redirects.json` holds exact old-path → new-path pairs. It is generated by
the importer and checked into the repo. It is not secret, so it can be reviewed in a PR.

```json
[
  { "from": "/2026/11/09/constipation-or-ibs-a-guide-before-choosing-ayurvedic-care-in-bangalore",
    "to": "/blog/constipation-or-ibs-a-guide-before-choosing-ayurvedic-care-in-bangalore" },
  { "from": "/2025/12/17/why-ayurveda-recommends-eating-curd-only-winter-and-only-during-day",
    "to": "/blog/why-ayurveda-recommends-eating-curd-only-in-winter-and-only-during-the-day" }
]
```

- **What goes in it.** About 216 entries:
  - one per current post (195, plus any published before launch);
  - the 21 renamed-post URLs that WordPress redirects today. Their target comes from where WordPress
    sends them, so they go straight to the new URL in one hop.
- **How `from` is written.** It is stored without the trailing `/`. The lookup strips the slash
  first, so `/2026/11/09/x/` and `/2026/11/09/x` both match.

### Rules for the rest

Written in code, not in the file:

| Old URL (with or without `/`) | Goes to |
|---|---|
| `/blogs`, `/blogs/<n>`, `/blogs/page/<n>` (old list pages) | `/blog` |
| `/category/<slug>/page/<n>` | `/category/<slug>?page=<n>` (`n` = 1: `/category/<slug>`) |
| `/category/<slug>/feed` | `/category/<slug>` |
| `/category`, `/tag`, `/feed` | `/blog` |
| `/author/…` | `/about-us` |
| `/tag/<slug>/…` | the tag's closest category (route `src/app/tag/[...path]/route.ts`, from the API); unknown tag: 410 |

### How redirects are served

`apps/storefront/src/proxy.ts` is Next 16's request hook. The storefront does not have one yet. For
each request it:

1. **Normalises the path**: decodes it and strips the trailing `/`.
2. **Checks the redirect file.** The file is loaded once into a `Map`. On a match, it returns a
   **301** to the target. One hop, also for the slash version.
3. **Checks the pattern rules.** On a match, it returns a 301 to `/blog`.
4. **Strips a trailing `/`.** If the path only ended in `/`, it returns a 308 to the same path without
   it.
5. **Otherwise**, the request carries on as normal.

Two supporting settings:

- Set `skipTrailingSlashRedirect: true` in `next.config.ts`. Without it, Next strips the slash first,
  and old post links would take two hops (`/x/` → `/x` → `/blog/slug`).
- The matcher skips `/_next`, `/api` and static files, so normal page loads pay nothing extra.

The lookup is a small pure function, `resolveRedirect(path)`, with unit tests for: a post with and
without `/`, a renamed post, `/blogs/3/`, a tag, a category, and an unknown path (no redirect).

**Unknown old post URLs.** The 94 old URLs that already return 404 on WordPress keep returning 404.
There is nothing to send them to.

**Updating the file.**

- **Importer re-runs.** Each re-run (for example to pick up the last posts before launch) regenerates
  the file. Commit it with the import.
- **Checker.** `tooling/check-redirects` requests every `from` against staging. Each must give exactly
  one 301 to a 200 page. It tests the 86 posts with 10+ clicks first.

### Later

The file covers WordPress URLs only. If posts are ever renamed in admin, move redirects into a
database table that admin writes to automatically, and have the proxy read from it.

## Engine folders

`CLAUDE.md` says `apps/api`, `apps/admin` and `packages/*` are engine folders and read-only in a client
repo. The blog needs a database table, API routes and admin screens, which all live in those folders.
Building them here is Keva's decision. The cost is that `git merge engine/main` may conflict later.

To keep conflicts small:

- **Put blog code in new files.** Examples: `packages/db/src/schema-blog.ts`, `apps/api/src/routes/blog.ts`,
  `apps/admin/src/pages/blog/*`, `packages/storefront-kit/src/blog.ts`.
- **Limit edits to existing engine files** to one-line hooks: register the route, export the schema,
  add a nav item, add a router entry.
- **Add `BLOG.md`** listing those hook lines, so they can be re-applied by hand after a conflict.
- **Update `CLIENT.md`**: add a line saying the blog is a Keva-owned exception inside engine folders.

## Design

### 1. Database

Five tables of the blog's own. The engine's `pages` table is not used for posts. The blog lives in
this repo, so it keeps its data separate from engine tables that engine updates may change.

```text
blog_posts
  id uuid pk
  slug text unique not null          -- the URL: /blog/<slug>; locked once published
  title text not null
  body text not null                 -- sanitised HTML
  excerpt text
  cover_image text                   -- URL in our media storage
  cover_alt text
  seo_title text                     -- imported from Yoast; <title> when set
  seo_description text               -- imported from Yoast
  status text not null default 'draft'   -- draft | published
  published_at timestamptz
  updated_at timestamptz not null default now()
  reading_minutes int
  source text, source_id text        -- 'wordpress' + WP post id; unique together; makes re-imports safe
  legacy_path text                   -- e.g. /2026/10/03/<slug>/; used to build redirects.json

blog_categories
  id uuid pk
  slug text unique not null
  name text not null
  description text
  position int default 0
  created_at, updated_at

blog_tags
  id uuid pk
  slug text unique not null
  name text not null
  created_at

blog_post_categories               -- a post can have many categories
  post_id uuid fk blog_posts.id on delete cascade
  category_id uuid fk blog_categories.id on delete restrict
  is_primary boolean default false   -- exactly one per post; shown first
  pk (post_id, category_id)
  index (category_id, post_id)

blog_post_tags                     -- a post can have many tags
  post_id uuid fk blog_posts.id on delete cascade
  tag_id uuid fk blog_tags.id on delete cascade
  pk (post_id, tag_id)
  index (tag_id, post_id)
```

- **Index** on `blog_posts (status, published_at desc)` for the paginated list.
- **RLS**: anon can read published posts and all categories and tags. Writes go through the admin API
  only (`content.*` permissions, audited).
- **Location**: the Drizzle schema goes in a new file, `packages/db/src/schema-blog.ts`, with its own
  migration. It is re-exported from `schema.ts` with one line (see "Engine folders").

### 2. API (`apps/api/src/routes/blog.ts`)

| Route | Returns |
|---|---|
| `GET /v1/blog/posts?page=&perPage=12` | `{ items, page, pageCount, total }`. Each item has slug, title, excerpt, cover, published date, primary category. No body. |
| `GET /v1/blog/posts/:slug` | **One call for the post page**: `{ post, categories, tags, related }`. `related` is the 4 related posts as list items. 404 if not published. |
| Admin: `/v1/admin/blog/posts`, `/v1/admin/blog/categories`, `/v1/admin/blog/tags` | CRUD, using the existing `content.*` permissions, audited |

**Single post and related posts come from the same API call.**

- The post page needs both every time, so the API returns them together. That is one request from
  the storefront, and the page is cached as one unit.
- The API runs the post query and the related query, then sends one response.
- Related posts change only when a post is published or edited, and that is exactly when the cache
  is refreshed.

**How related posts are chosen.** Published posts other than this one are scored:

| Shared with this post | Points |
|---|---|
| the primary category | 3 |
| each other category | 2 |
| each tag | 1 |

- Highest score first, then newest.
- If fewer than 4 posts score above 0, fill with the latest posts.
- This is one SQL query over the two join tables, which is fast for a few hundred posts.

**Other rules.**

- **Sanitise post HTML when it is saved**, with the same allowlist sanitiser the importer uses. This
  prevents stored XSS from admin input.
- **Deleting a category** is refused while posts use it, unless the request says which category those
  posts move to.
- **Deleting a tag** removes it from its posts.
- **Merging tags.** Admin can merge two tags (for example *Best Ayurveda clinic in Bangalore* into
  *Best Ayurvedic clinic in Bangalore*): posts move to the kept tag, and the other is deleted.

### 3. Admin (`apps/admin/src/pages/blog/`)

- **Blog → Posts**: list with search, status filter, category filter and pagination.
- **Post editor**:
  - Title, slug, body (`RichTextEditor`), excerpt, cover image (`MediaManager`).
  - Publish date, draft/published, SEO fields. The slug is locked once the post is published, because it is the URL.
  - **Category multi-select** with a "primary" toggle and **"+ New category"**, which creates a category
    without leaving the editor.
  - **Tag input**: type to search existing tags. Pressing Enter on a new name creates the tag. Tags
    show as removable chips.
  - Preview link.
  - It shows the live URL, e.g. `/blog/<slug>`.
- **Blog → Categories**: create, edit and reorder categories. Delete with a "move posts to…" choice.
- **Blog → Tags**: list with post counts, rename, merge, delete.

### 4. Storefront

- **List pages**: card grid, 12 per page, numbered pagination below (`/blog?page=2`).
- **Post page**: one API call (`GET /v1/blog/posts/:slug`). The template renders breadcrumb, title,
  date, reading time, cover, body, 4 related posts, and a consultation call
  to action. Author "KevaTeam" is in the schema only, as on WordPress today.
- **Body styles**: add `prose`-style typography for imported HTML. Tables must scroll sideways on
  mobile.
- **Caching**: cached Server Components, revalidated when admin publishes a post.

### 5. Import (`tooling/` in this repo: `pnpm import:wordpress`)

Dry run first, then apply from the saved snapshot. Snapshots go in `out/`, which is git-ignored.

1. **Fetch** posts, categories, tags and featured media from the public REST API.
2. **Categories**: create the 14 that have posts, with the same slugs and names (WordPress HTML
   entities such as `&amp;` decoded). The post's first WordPress category becomes its primary
   category.
3. **Tags**: create the 219 that have posts, with the same slugs and names. Link each post to its
   tags. No clean-up during import; merge near-duplicates later in admin.
4. **Posts**:

   | WordPress field | Our field |
   |---|---|
   | `slug` | slug (unchanged) |
   | `date` | publish date (keeps the URL date identical) |
   | `content` | body (sanitised) |
   | `excerpt` | excerpt |
   | Yoast title / description | SEO title / description |

5. **Images**: download the 194 featured images and 5 body images to our media storage and rewrite
   their URLs. They will break once WordPress is switched off.
6. **Report** (`summary.md`): counts, the post with the `<script>`, and any image failures.
7. **Re-running** updates only posts changed in WordPress. This catches posts published during the move.

## Categories and tags: what they are used for

| Use | Effect | In this plan |
|---|---|---|
| **In the `Article` schema**: tags as `keywords`, categories as `articleSection` | WordPress does this today (Yoast). Google's documented Article properties do not include `keywords`, so expect little direct ranking effect. It does describe each post's topics to search engines and AI crawlers that read schema. It costs nothing, and dropping it would be a change during the move. | **Yes, kept exactly** (checked by the parity tool) |
| **Related posts** from shared categories and tags | Each post links to 4 posts on the same topic. Internal links help Google find and understand topics, and keep readers on the site. | Yes |
| **Organising posts** in admin | Filter and find posts by category or tag | Yes |
| **Category and tag pages** (`/category/x`, `/tag/x`) | 20 clicks in 3 months together; single-post tag pages are thin content (Keva decision: useless) | No; old URLs 301 to `/blog` |

**Coverage today.** Of 195 posts, 116 have tags and 79 have none. 47 are only in *Uncategorized*, so
they carry no `articleSection` (Yoast leaves *Uncategorized* out). Those posts gain from tags and real
categories, but adding them is a content change: do it after the move settles, not during it.

**Tag quality matters** for both the schema and related posts. 205 of Keva's 219 tags are on only one
post, and some are near-duplicates (*Best Ayurvedic clinic in Bangalore* vs *Best Ayurveda clinic in
Bangalore*). They are imported as they are, so the schema matches on launch day. After the move has
settled, merge the duplicates in admin and reuse existing tags on new posts.

## Search Console findings (6 Dec 2026)

Read from the `https://www.kevaayurveda.com/` property: Page indexing report, and Performance for the
last 3 months (4 Sep – 3 Dec 2026). Exports are kept outside the repo; they are client data.

**Indexing**

| | Indexed | Not indexed |
|---|---|---|
| Whole site | 531 | 174 |
| Posts | 192 of 195. The 3 not yet seen are the newest. | 2 old post URLs are "Page with redirect" (renamed posts; fine). |
| Tag pages | 223 | 23 "crawled, not indexed" |
| Category pages | 43 (incl. `/page/<n>/`) | 10 |
| Author pages | 18 | – |
| Other site pages (home, services, etc.) | 51 | – |

The remaining "not indexed" entries are date archives (`/2026/11/`, set to noindex) and WordPress
system URLs. None of them matter.

**Traffic, last 3 months** (5,840 clicks in total)

| Page type | Pages with impressions | Clicks | Share |
|---|---|---|---|
| Posts | 192 | 3,884 | 65% |
| Other site pages (home alone: 1,130) | 63 | 2,022 | 34% |
| Tag pages | 186 | 15 | 0.3% |
| Category pages | 42 | 5 | 0.1% |
| `/blogs` list pages | 5 | 5 | 0.1% |
| Author pages | 18 | 0 | 0% |

**What this decides**

- **The posts are what matter.**
  - 86 posts got 10 or more clicks; 168 got at least one.
  - Top posts: Panchakarma cost (267 clicks), varicocele (201), curd in winter (199, 65k impressions),
    honey with warm water (132, 62k impressions).
  - These 86 posts are the must-not-break list. The URL checker tests them first.
- **Tags: drop them.** 223 tag pages are indexed, but together they got 15 clicks in 3 months, none
  more than 1. They all 301 to `/blog`; none needs its own target.
- **Categories and author pages: drop them**, as decided. 5 clicks and 0 clicks; all 301 to `/blog`.
- **Old post slugs.** Google still shows 117 post URLs that are not current posts.
  - 94 of them already return 404 on WordPress, so there is nothing to keep.
  - 21 redirect to a renamed post (WordPress remembers old slugs).
  - The importer records those 21 (old URL → current post) and adds them to the redirect map,
    otherwise they would start returning 404.
- **New post URLs.** All 192 indexed posts move from `/<date>/<slug>/` to `/blog/<slug>`, each with
  a single 301 from the redirect file. 301s carry the ranking across. Expect some movement for a few
  weeks while Google re-crawls. The checker guards the 86 top posts.
- **Outside the blog: 34% of clicks come from the 51 non-blog pages.** They are not in this plan's
  scope, but when Next replaces WordPress on `www`, each of those URLs must exist or redirect too. Track
  them in the wider site migration.

## Delivery order

| # | Work | Size |
|---|---|---|
| 0 | Lower the `www` DNS TTL a week before launch | – |
| 1 | Tables (posts, categories, tags, two join tables), migration, RLS, tests | 1 day |
| 2 | API: list, single post with related posts in one response, admin CRUD for posts, categories and tags; sanitise on save; tests | 1½ days |
| 3 | Admin: posts, editor (categories and tags, created inline), categories and tags screens | 2 days |
| 4 | Importer (dry run, report, apply, images; keeps Yoast title, description and dates exactly; writes `redirects.json`) | 1½ days |
| 5 | Storefront: `/blog` list with pagination, `/blog/[slug]` template with related posts, SEO tags and schema matching Yoast, sitemaps; `proxy.ts`, redirect file, tests | 2 days |
| 6 | `tooling/seo-parity` and `tooling/check-redirects`; staging import; zero parity differences; Core Web Vitals on the top 10 posts; mobile QA | 1 day |
| 7 | Launch (below), then 4 weeks of daily monitoring | ½ day + monitoring |

`pnpm check` passes after every step.

### Launch day

1. **Freeze WordPress.** Stop publishing the day before. Re-run the import, which regenerates
   `redirects.json`, and the parity check.
2. **Pick a quiet day.** Launch on a weekday morning; avoid sales or campaign days.
3. **Switch traffic.** Point `www` at Vercel. The whole site moves.
4. **Run the URL checker against production right away.** Every old URL must give one 301 to a 200
   page. Fix any failure, or roll back, within the hour.
5. **Tell Google.** Submit both sitemaps (new, and old URLs for 4 weeks). Request indexing for the top
   10 posts.
6. **Keep the way back open.** Keep WordPress on its private hostname for 60 days. Then take a final
   backup and shut it down.

## Open questions

None for the blog. WordPress has 0 published comments, so the new blog has no comments.
