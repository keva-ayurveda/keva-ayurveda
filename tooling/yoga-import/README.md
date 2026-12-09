# Yoga content capture

Turns the source yoga site's script bundle into three JSON files in `data/`. The source site is being
shut down, so these files are the only copy of its course content once it is gone. The bundle is read
as text and never executed; it is not stored in the repo.

```
pnpm --filter yoga-import extract <bundle.js> <sitemap.xml>
```

- `data/catalog.json`: 9 categories, 55 courses (14 live, 41 coming soon). A course with no published
  videos is `coming_soon` with no lessons. A live course has one lesson per day from 1 to its length
  (or its highest day entry, if larger); days without a video have `videoRef: null`. `lengthDays` is
  `null` for coming-soon courses that have no duration.
- `data/challenge.json`: 4 levels, 5 quiz questions, 21 talk titles, poses (Sanskrit and English) and
  the level `recommend` rule.
- `data/redirects.json`: every sitemap path, plus `/kevaayurveda`, mapped to the new `/yoga` pages.

## Level recommendation rule

The rule was recovered from the bundle's own code (not the fallback). First match wins: Seedling if the
experience answer is "Complete beginner" or the daily time answer is "15–20 mins"; then Sapling for
"Tried a few classes" or "20–30 mins"; then Phoenix for "Regular practitioner" or "45+ mins"; otherwise
Warrior. If the code cannot be found in a future bundle, the extractor falls back to: experience
1 to 4 maps to Seedling, Sapling, Warrior, Phoenix, lowered one level when the time answer is "15–20 mins".

## Brand

The source brand name and the therapist's WhatsApp prompts are not in the JSON (checked by grep).

## Tests

`pnpm --filter yoga-import test`

## Seed

Loads `data/catalog.json` into the yoga tables (categories, courses, lessons, price options).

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
  - courses: title, subtitle, description, length, category, position. Never `status`, so a course an
    admin hid stays hidden;
  - lessons: only when the JSON has a video, it sets provider, video reference and `ready`. A lesson
    the JSON has no video for is not touched, and an existing title is never replaced with an empty one;
  - price options: never updated, with or without `--force`.
- Price options are inserted only for courses created in the same run. A course that already exists gets no
  option from the seed, even if the admin renamed, replaced or removed its options, so a re-run never puts an
  old price back on sale. The output says so, and `--dry-run` counts every planned option (as for an empty database).
- It never deletes rows. All writes run in one transaction and it prints inserted / skipped / updated
  counts per table.
- Prices for new rows are set in `src/seed-plan.ts` (paise): 1 month 199900 (249900 for pregnancy
  courses), 3 months 349900 (inactive, non-pregnancy courses only). Coming-soon courses get no price options.
