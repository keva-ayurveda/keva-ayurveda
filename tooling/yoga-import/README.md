# Yoga catalogue seed

`data/catalog.json` is a saved copy of the yoga catalogue, used only to fill an empty database (a new environment
or a test database). The live catalogue follows Aureva Yoga's public course list by itself (the API's course
sync, see YOGA.md rule 14), so this file is not kept up to date after 16 Dec 2026.

- `data/catalog.json`: 9 categories, 55 courses. Per course: title, subtitle, description, `lengthDays` (`null`
  when a coming-soon course has none), category, `status`, `pregnancy`, `aurevaCourseId` and `price` (integer
  paise, for one month). `aurevaCourseId` is the slug with hyphens turned to underscores.

The first design's capture tool (which read lessons and a 21-day challenge out of the old site's script bundle)
and its redirect list were removed in December 2026: Keva only sells the courses, Aureva Yoga delivers them.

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
