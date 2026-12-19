# Yoga content capture

Turns the source yoga site's script bundle into JSON files in `data/`. The source site is being
shut down, so these files are the only copy of its course content once it is gone. Keva now only sells
the courses (Aureva Yoga delivers them), so `catalog.json` has been trimmed by hand: see below. The bundle is read
as text and never executed; it is not stored in the repo.

```
pnpm --filter yoga-import extract <bundle.js> <sitemap.xml>
```

- `data/catalog.json`: 9 categories, 55 courses (17 live, 37 coming soon, 1 hidden). Per course:
  title, subtitle, description, `lengthDays` (`null` when a coming-soon course has none), category,
  `status`, `pregnancy`, `aurevaCourseId` and `price` (integer paise). `aurevaCourseId` is the slug with
  hyphens turned to underscores; `yoga-asthma` is `hidden` with a null ID (Aureva has no ID for it yet).
  Statuses follow Aureva's list of 16 Dec 2026 (docs/plans/2026-12-16-yoga-aureva-integration.md).
  The lesson arrays and `challenge.json` of the first capture were removed: nothing reads them. Running
  `extract` again would write them back, so do not re-run it over the trimmed catalogue.
- `data/redirects.json`: **obsolete, do not use.** Every sitemap path of the old site, plus `/kevaayurveda`, mapped
  to the first design's `/yoga` pages (some, such as `/yoga/challenge`, no longer exist). Aureva Yoga's site stays up
  and delivers the courses, so it must not be redirected to Keva. Nothing reads this file; `extract` still writes it.

## Tests

`pnpm --filter yoga-import test`

## Seed

Loads `data/catalog.json` into the yoga tables (categories and courses).

```
npx pnpm@9.15.9 --filter yoga-import seed --dry-run         # print what would be written; never opens the database
npx pnpm@9.15.9 --filter yoga-import seed                   # print the target database and what would be written; writes nothing
npx pnpm@9.15.9 --filter yoga-import seed --yes             # insert what is missing
npx pnpm@9.15.9 --filter yoga-import seed --yes --force     # also refresh catalogue text on existing rows
```

- Needs `DATABASE_URL` (root `.env` or the environment); it exits with a message if it is missing.
- A real write needs `--yes`. Before anything is written it prints the target as host and database
  name only (never the user or password). Without `--yes` it stops after printing the target.
- Without `--force`, rows that already exist are left alone, so admin edits survive a re-run.
- `--force` only refreshes catalogue text on existing rows:
  - categories: name, position;
  - courses: title, subtitle, description, length, category, position. Never `status`, `price` or
    `aurevaCourseId`, so a course an admin hid, re-priced or re-mapped stays that way.
- Status, price and Aureva course ID are written only when a course row is created. A re-run never puts
  an old price or status back. The output says so.
- It never deletes rows. All writes run in one transaction and it prints inserted / skipped / updated
  counts per table.
- Prices for new rows come from `data/catalog.json` (paise): 199900, or 249900 for pregnancy courses.
