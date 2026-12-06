# WordPress → blog importer

One-off tool that copies the WordPress blog into the blog tables (`blog_posts`, `blog_categories`,
`blog_tags` and the two link tables), re-hosts the images, and writes the redirect file
`apps/storefront/src/content/redirects.json`. Plan: `docs/plans/2026-12-05-blog-migration.md`.

It reads the public WordPress REST API (`/wp-json/wp/v2`, no keys). Nothing is uploaded and nothing
is written to the database without `--apply`.

## 1. Dry run

From the repo root:

```
pnpm --filter @keva/wordpress-import import:wordpress \
  --url https://www.kevaayurveda.com \
  --old-urls ./old-urls.txt \
  --no-db
```

- `--old-urls <file>` (optional): old post URLs, one per line (for example from Search Console).
  Each is requested from WordPress without following redirects. A redirect is written when
  WordPress 301s it to a current post, or serves the post itself there with a canonical link.
  Lines that are not URLs on the site are ignored.
- `--no-db`: do not read the database; every post counts as new. Leave it out to compare with the
  database in `DATABASE_URL` (a read-only query) and see create / update / unchanged counts.

It writes, in `./out/wordpress-import/` (git-ignored):

| File | What it is |
|---|---|
| `source.json` | Snapshot of WordPress: posts, categories, tags, featured media, old-URL results |
| `summary.md` | The review document |
| `plan.json` | Every row as it would be stored, the image list and the redirect counts |

and it regenerates `apps/storefront/src/content/redirects.json`.

## 2. Review

Read `summary.md`. Check in particular:

- counts of posts, categories, tags, images and redirects;
- **What sanitising changed**: posts that lost a `<script>` or `<iframe>`, dropped images, body
  `<h1>` headings stored as `<h2>`, in-page links whose target `id` was removed, and any post whose
  word count moved by more than 2%;
- **Images**: problems (wrong type, too large to convert) and the originals over 2 MB, which are
  converted to WebP like every other image;
- **Redirects**: the renamed-post list, and the old URLs that get no redirect.

Review the diff of `redirects.json` too.

## 3. Apply

Apply from the snapshot you reviewed, so what is written is what you read:

```
pnpm --filter @keva/wordpress-import import:wordpress \
  --from-file ./out/wordpress-import/source.json --apply
```

Needs in the root `.env`: `DATABASE_URL`, and for images `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` (`MEDIA_CDN_URL` is used for the public URL when set). The blog
migration must have been run first.

What it does:

1. Creates the categories and tags that do not exist yet, matched by slug. An existing one is not
   changed.
2. For each post that needs writing: makes sure its images are in the bucket, then in one
   transaction inserts or updates the row by `(source, source_id)` = `('wordpress', <WP id>)` and
   replaces its category and tag links.
3. Writes `apply-result.json` (created / updated / unchanged / failed, image results). The exit
   code is 1 when a post or an image failed.

Commit `redirects.json` with the import.

### Options

| Flag | Meaning |
|---|---|
| `--status draft\|published` | Status of newly created posts. Default `published`. An existing post keeps its status. |
| `--skip-images` | Upload nothing; image URLs keep pointing at WordPress. |
| `--force` | Rewrite every post, also ones WordPress has not changed. Overwrites edits made in admin. |
| `--out <dir>` | Output folder. Default `./out/wordpress-import`. |
| `--redirects-out <path>` | Redirect file to write. Default `apps/storefront/src/content/redirects.json`. |

## Re-running

Running again is safe. To pick up posts published since the snapshot, run with `--url` again
(dry run), review, then apply the new snapshot.

- **Posts.** On import, `updated_at` is set to the post's WordPress `modified_gmt`. A later run
  rewrites a post only when WordPress's `modified_gmt` is newer than the row's `updated_at`. A post
  edited in admin has a newer `updated_at`, so the importer leaves it alone unless WordPress
  changes after that edit, or `--force` is given.
- **Images.** The object path comes from the WordPress URL
  (`…/wp-content/uploads/2026/12/a.png` → `blogs/2026-12-a-png.webp`). An object that exists
  is skipped.
- **Image failures.** The post is still written, with that image's WordPress URL. Fix the cause
  and re-run with `--force`.
- **Redirect file.** Entries whose `from` starts with `/YYYY/MM/DD/` belong to the importer and
  are rebuilt on every run. All other entries are kept. The old-URL results are saved in
  `source.json`, so `--from-file` without `--old-urls` reproduces the same file.

## What is mapped

| WordPress | Blog |
|---|---|
| `slug` | `slug` (unchanged) |
| `title.rendered` | `title` (entities decoded) |
| `content.rendered` | `body`: sanitised with `@store/db/html`, then internal links rewritten |
| `excerpt.rendered` | `excerpt` (plain text) |
| `date_gmt` | `published_at` |
| `modified_gmt` | `updated_at` |
| Yoast title | `seo_title`, entities decoded, suffix kept: the exact text of today's `<title>` |
| Yoast description | `seo_description`, or null when Yoast has none |
| Featured media `source_url`, `alt_text` | `cover_image` (re-hosted), `cover_alt` |
| `id` | `source = 'wordpress'`, `source_id` |
| `link` | `legacy_path`: decoded path, no trailing slash |
| — | `reading_minutes`: words / 200, rounded up |

- **Categories and tags**: only those with posts; same slug; name decoded.
- **Order of a post's terms**: the order Yoast prints in `Article.articleSection` / `keywords`,
  then the post's remaining terms in WordPress order. The first category is the primary one.
  Yoast leaves *Uncategorized* out; the link is still imported.
- **Links in bodies**: a link to an old post URL (absolute or relative, either host form, also a
  renamed-post URL from `--old-urls`) becomes `/blog/<slug>`. Links to `/category/…`, `/tag/…`,
  `/author/…` and the old `/blogs` list become `/blog`. Other links are not changed.
- **Images**: featured images and body images under `/wp-content/` go to the public
  `product-media` bucket, the one the API's media-URL check accepts. The bucket takes JPEG, PNG,
  WebP and AVIF up to 2 MB. Every image is converted to WebP (at most 1600 px wide, quality 82) before upload.

## Redirect file format

An array of `{ "from", "to" }`, sorted by `from`. Both are paths with no host, no query and no
trailing slash, **decoded** (`%f0%9f%8c%bf-x` is written as `🌿-x`). The storefront proxy must
decode the request path and strip the trailing slash before the lookup.

## Development

```
pnpm --filter @keva/wordpress-import typecheck
pnpm --filter @keva/wordpress-import test
```

`map.ts`, `plan.ts`, `report.ts` and the planning half of `images.ts` and `redirects.ts` are pure
and unit-tested with the small fixture in `fixtures.ts`. The only code that writes is
`createStorage().ensure()` in `images.ts` and `upsertTerms` / `writePost` in `db.ts`; `cli.ts`
calls them only under `--apply`.
