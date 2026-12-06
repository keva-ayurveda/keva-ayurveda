# SEO checks for the blog move

Two command-line checks for the WordPress → Next.js launch. Both only read: they send `GET` requests and
write report files. They never touch a database.

| Check | What it proves |
|---|---|
| `check-redirects` | Every old URL reaches its new page in **one** `301`, and that page answers `200`. |
| `seo-parity` | Each new post page carries the same SEO content as its WordPress page: title, description, headings, body text, images, Open Graph and structured data. |

The plan they belong to is `docs/plans/2026-12-05-blog-migration.md` ("Launch safeguards" and "Redirects").

No dependencies beyond Node 22. `pnpm` examples below use `npx -y pnpm@9.15.9` where pnpm is not installed.

## Run before launch (against staging)

```bash
# 1. Redirects. The posts with the most clicks go first.
pnpm --filter @keva/seo-checks check:redirects --base https://<staging-host> --priority top-posts.txt

# 2. Parity: WordPress (still live) against staging. About 200 posts; takes a few minutes.
pnpm --filter @keva/seo-checks check:parity --new https://<staging-host>
```

Both must end with `Result: PASS` (exit code 0) before the domain is switched.

- `top-posts.txt` is a list of old paths or full old URLs, one per line (for example the 86 posts with 10+
  clicks, exported from Search Console). Lines starting with `#` are ignored.
- To work on one post while fixing the template: `check:parity --new … --only fatty-liver`, or `--limit 10`.
- If staging is behind a login wall or sends `X-Robots-Tag: noindex`, parity reports `robots` on every post.
  That is correct for staging; it must be gone in production.

## Run right after launch (against production)

Once the domain points at the new site, WordPress is no longer reachable at the old address, so the parity
check cannot be repeated (unless the old site is kept on another host; then pass it as `--old`). Run the
redirect check against the live domain straight away:

```bash
pnpm --filter @keva/seo-checks check:redirects --base https://www.kevaayurveda.com \
  --priority top-posts.txt --urls old-urls.txt --concurrency 2 --delay 200
```

- `old-urls.txt` is optional: any other old URLs worth watching (Search Console's "top pages" export, the
  old sitemap). URLs in it that have a mapping are judged; the others are only recorded with their status.
- Run it again after every redeploy in the first weeks, and after every regeneration of `redirects.json`.

## Options

`check-redirects`

| Option | Meaning | Default |
|---|---|---|
| `--base <origin>` | Site to test | required |
| `--redirects <file>` | The redirect file | `apps/storefront/src/content/redirects.json` |
| `--urls <file>` | Extra old URLs or paths, one per line | none |
| `--priority <file>` | Paths to test first | none |
| `--concurrency <n>` | Parallel requests | 4 |
| `--delay <ms>` | Pause before each request | 0 |
| `--out <dir>` | Report directory | `./out/seo-checks` |
| `--allow-empty` | Do not fail on an empty redirect file | off |

`seo-parity`

| Option | Meaning | Default |
|---|---|---|
| `--new <origin>` | New site | required |
| `--old <origin>` | Old site | `https://www.kevaayurveda.com` |
| `--redirects <file>` | Pairs old path → new path | same file as above |
| `--limit <n>` | Only the first n pairs | all |
| `--only <text>` | Only pairs whose path contains the text | all |
| `--concurrency <n>` | Posts compared in parallel | 3 |
| `--delay <ms>` | Pause before each request | 250 |
| `--out <dir>` | Report directory | `./out/seo-checks` |
| `--allow-empty` | Do not fail when nothing was compared | off |

Relative paths are read from the directory the command is typed in. `out/` is git-ignored.

Exit codes: `0` pass, `1` at least one failure, `2` the check could not run (bad option, unreadable file).

## check-redirects: the rules

For every entry of `redirects.json` it requests the old path **twice**, with and without the trailing `/`,
without following redirects. A URL passes only if all three hold:

1. The first response is a `301`.
2. Its `Location` is exactly the entry's `to` on the same site (no trailing slash, no other host).
3. A second request to that page returns `200`, not another redirect.

So the chain is always `301 → 200`. Everything else fails, with the reason in the report:

- `302` / `307`: a temporary redirect does not move the ranking.
- **`308`: fails on a mapped URL.** The usual cause is Next stripping the trailing slash before the redirect
  lookup runs (`/2026/10/03/x/` → `308` → `/2026/10/03/x` → `301` → `/blog/x`): two hops. A `308` is accepted
  **only** as the plain trailing-slash clean-up of a path that has no mapping; such URLs appear under
  "Recorded only" and are never judged.
- the target returns `404`, or redirects again.

The same rules apply to old URLs that have no page any more. A built-in sample of each is tested, with and
without `/`, and must `301` to `/blog`:

`/blogs` · `/blogs/2` · `/blogs/page/2` · `/category/ayurveda` · `/category/ayurveda/page/2` ·
`/tag/ayurveda` · `/author/kevateam` · `/feed`

It also checks the redirect file itself: `from` has no host and no trailing slash, `to` is `/blog/<slug>`, no
duplicate `from`, and no `to` that is itself a `from` (that would be two hops). An empty file fails, because
a run that tested no post proves nothing.

### Reading `redirects-report.md`

- **Top table**: how many URLs were tested and failed, per group. Priority URLs are counted separately.
- **Failures**: one row per URL: what was expected, the status chain that came back, and why it fails.
- **Priority URLs with no mapping**: in the priority file, but not in `redirects.json`. Check each: a
  popular old post missing from the file loses its ranking.
- **Recorded only**: URLs from `--urls` with no mapping. Not judged; read the chain yourself.
- **Passed**: folded away.

`redirects-report.json` has the same data per URL: `chain` (each hop's `status` and `location`), `pass`,
`reason`, `notes`.

## seo-parity: what is compared

The old page is fetched at `<old><from>/`, the new page at `<new><to>`. The new page must answer `200`
directly.

| Item | Rule |
|---|---|
| `<title>` | Exact, after decoding entities (`&#8217;` → `’`) and collapsing whitespace |
| Meta description | Exact. Absent on both is fine; added or removed is a difference |
| Robots | New page must not be `noindex` (meta tag or `X-Robots-Tag` header). Other differences are a note |
| Canonical | New must be exactly `<new origin>/blog/<slug>`. Shown as an **expected change**; anything else fails |
| `<h1>` | New page has exactly one, equal to the old post title |
| Heading outline | h2 and h3 texts inside the body, same order, same level |
| Word count | Visible words in the body within 2% |
| Tables, images | Same number in the body. An image that had alt text must still have some |
| Open Graph | `og:title`, `og:description`, `og:type` exact; `article:published_time` the same moment |
| JSON-LD types | Every type on the old page (`Article`, `BreadcrumbList`, `WebPage`, `Organization`, `Person`, …) exists on the new page. Extra types on the new page are a note |
| JSON-LD `Article` | `headline`, `datePublished` (same moment), author name, `keywords` and `articleSection` (same items, same order; absent on both is fine) |

Details worth knowing:

- **Dates** are compared as moments, so `2026-10-03T15:52:21+00:00` equals `2026-10-03T15:52:21.000Z`.
- **Several h1s on WordPress.** Some old posts have h1 headings typed into the body, next to the theme's
  title h1. The post title is the h1 that equals the schema `headline`, `og:title` or `<title>` (with or
  without the ` - Site name` ending). If none matches, the only h1 outside the body is used; if that is not
  unique either, the report says so. On the new page those body h1s must become h2: the outline rule accepts
  exactly that change (old h1 → new h2) and reports it as expected.
- **Renamed posts.** When WordPress redirects an old URL to another old URL that is also in the file, the
  pair is listed as an alias and skipped: its target is compared once already.

### Where the article body is

Headings, words, tables and images are counted inside one container. The same list is tried on both pages;
the first match wins:

1. `[data-blog-body]`: any element with this attribute. **The new post template should put it on the
   element that wraps exactly the post body HTML**, with nothing else inside (no title, date, share buttons
   or related posts).
2. `.elementor-widget-theme-post-content`: the live WordPress theme (Elementor "Post Content" widget).
3. `.entry-content`: classic WordPress themes.
4. `.wp-block-post-content`: WordPress block themes.
5. The `<article>` with the most words. On the live WordPress pages `<article>` elements are the
   related-post cards, which is why rules 2–4 come first.
6. `<main>`.

If the new page falls back to rule 5 or 6, the container usually also holds the title and date, so the
outline and word count drift. The report names the container used for each post.

Limits of the text extraction: it reads HTML, not CSS. Text hidden with `display:none` still counts.
`<script>`, `<style>`, `<noscript>`, `<template>` and `<svg>` are ignored. A word is any run of characters
between spaces that holds a letter or a digit, so a lone emoji is not a word.

### Reading `parity-report.md`

- **First line**: how many posts match.
- **What differs most**: number of posts failing per field. One template bug shows up here as the same field
  on every post; fix that first and run again.
- **Posts that differ**: per post, each difference with the old and the new value (long values are cut;
  the JSON has them whole).
  - **DIFFERENT**: must be fixed before launch.
  - **expected change**: intended by the plan (the canonical; a body h1 turned into an h2).
  - **note**: for information; never fails the run.
- **Posts that match**: one line each, with their expected changes and notes.

`parity-report.json` holds, per post, `status` (`pass`, `fail`, `alias`), `findings` (`field`, `severity`,
`message`, `old`, `new`) and the body container and word count used on each side.

## Code

```
src/check-redirects.ts    command
src/seo-parity.ts         command
src/lib/html.ts           tag tokeniser, entity decoding, visible text       (pure)
src/lib/extract.ts        HTML → page facts; the body-container rules        (pure)
src/lib/compare.ts        old facts vs new facts → findings                  (pure)
src/lib/redirects.ts      test list, chain following, chain verdict          (pure; fetch is passed in)
src/lib/report.ts         Markdown reports                                   (pure)
src/lib/run.ts            GET with retries, worker pool, paths
src/fixtures/*.html       two real WordPress posts, trimmed, used by the tests
```

No HTML parsing library is used; `html.ts` reads only what the checks need. Fetched HTML is treated as
data.

```bash
pnpm --filter @keva/seo-checks test
pnpm --filter @keva/seo-checks typecheck
```
