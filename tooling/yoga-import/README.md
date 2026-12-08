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
