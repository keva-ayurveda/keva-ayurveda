/**
 * Seeds the yoga tables from data/catalog.json.
 *
 *   pnpm --filter yoga-import seed [--dry-run] [--yes] [--force]
 *
 * Existing rows are left alone unless --force is given, and --force refreshes catalogue text only
 * (see the *ForceSet functions in seed-plan.ts). Price options are inserted only for courses created in the
 * same run, and never updated. Nothing is ever
 * deleted. A real write needs --yes and prints its target first. All writes run in one transaction. --dry-run prints the counts and never touches
 * the database module.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Catalog } from './extract.js';
import { describeTarget } from './db-target.js';
import {
  buildSeedPlan,
  categoryForceSet,
  courseForceSet,
  lessonForceSet,
  priceOptionsToInsert,
  type SeedPlan,
} from './seed-plan.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = resolve(HERE, '../data/catalog.json');

interface Counts {
  inserted: number;
  skipped: number;
  updated: number;
}
type Summary = Record<'categories' | 'courses' | 'lessons' | 'priceOptions', Counts>;

const PRICE_RULE = 'Price options are written only for courses created in this run; existing courses keep their prices.';

function printSummary(title: string, s: Summary, verb = 'inserted'): void {
  console.log(title);
  for (const [table, c] of Object.entries(s)) {
    console.log(`  ${table}: ${verb} ${c.inserted}, skipped ${c.skipped}, updated ${c.updated}`);
  }
  console.log(`  ${PRICE_RULE}`);
}

function dryRunSummary(plan: SeedPlan): Summary {
  const only = (n: number): Counts => ({ inserted: n, skipped: 0, updated: 0 });
  return {
    categories: only(plan.categories.length),
    courses: only(plan.courses.length),
    lessons: only(plan.lessons.length),
    priceOptions: only(plan.priceOptions.length),
  };
}

async function write(plan: SeedPlan, force: boolean): Promise<Summary> {
  // @store/db opens its connection from DATABASE_URL when first imported, so import it only here.
  const { db, yogaCategories, yogaCourses, yogaLessons, yogaPriceOptions } = await import('@store/db');
  const { eq } = await import('drizzle-orm');
  const summary: Summary = {
    categories: { inserted: 0, skipped: 0, updated: 0 },
    courses: { inserted: 0, skipped: 0, updated: 0 },
    lessons: { inserted: 0, skipped: 0, updated: 0 },
    priceOptions: { inserted: 0, skipped: 0, updated: 0 },
  };
  const now = new Date();

  await db.transaction(async (tx) => {
    // Categories, keyed by slug.
    const catIds = new Map((await tx.select({ id: yogaCategories.id, slug: yogaCategories.slug }).from(yogaCategories)).map((r) => [r.slug, r.id]));
    for (const c of plan.categories) {
      const id = catIds.get(c.slug);
      if (!id) {
        const [row] = await tx.insert(yogaCategories).values(c).onConflictDoNothing().returning({ id: yogaCategories.id });
        if (row) {
          catIds.set(c.slug, row.id);
          summary.categories.inserted++;
          continue;
        }
        throw new Error(`Category ${c.slug} appeared during the seed; run again.`);
      }
      if (force) {
        await tx.update(yogaCategories).set({ ...categoryForceSet(c), updatedAt: now }).where(eq(yogaCategories.id, id));
        summary.categories.updated++;
      } else summary.categories.skipped++;
    }

    // Courses, keyed by slug. Remember which ones this run creates: only those get price options.
    const createdCourses = new Set<string>();
    const courseIds = new Map((await tx.select({ id: yogaCourses.id, slug: yogaCourses.slug }).from(yogaCourses)).map((r) => [r.slug, r.id]));
    for (const c of plan.courses) {
      const categoryId = catIds.get(c.categorySlug);
      if (!categoryId) throw new Error(`Course ${c.slug}: unknown category ${c.categorySlug}`);
      const { categorySlug: _unused, ...rest } = c;
      const values = { ...rest, categoryId };
      const id = courseIds.get(c.slug);
      if (!id) {
        const [row] = await tx.insert(yogaCourses).values(values).onConflictDoNothing().returning({ id: yogaCourses.id });
        if (!row) throw new Error(`Course ${c.slug} appeared during the seed; run again.`);
        courseIds.set(c.slug, row.id);
        createdCourses.add(c.slug);
        summary.courses.inserted++;
      } else if (force) {
        await tx.update(yogaCourses).set({ ...courseForceSet(c, categoryId), updatedAt: now }).where(eq(yogaCourses.id, id));
        summary.courses.updated++;
      } else summary.courses.skipped++;
    }

    // Lessons, keyed by (course, day).
    const existingLessons = new Map(
      (await tx.select({ id: yogaLessons.id, courseId: yogaLessons.courseId, day: yogaLessons.dayNumber }).from(yogaLessons)).map((r) => [`${r.courseId}:${r.day}`, r.id]),
    );
    const newLessons: (typeof yogaLessons.$inferInsert)[] = [];
    for (const l of plan.lessons) {
      const courseId = courseIds.get(l.courseSlug);
      if (!courseId) throw new Error(`Lesson ${l.courseSlug} day ${l.dayNumber}: unknown course`);
      const { courseSlug: _unused, ...rest } = l;
      const values = { ...rest, courseId };
      const id = existingLessons.get(`${courseId}:${l.dayNumber}`);
      if (!id) newLessons.push(values);
      else {
        const set = force ? lessonForceSet(l) : null;
        if (set) {
          await tx.update(yogaLessons).set({ ...set, updatedAt: now }).where(eq(yogaLessons.id, id));
          summary.lessons.updated++;
        } else summary.lessons.skipped++;
      }
    }
    for (let i = 0; i < newLessons.length; i += 200) {
      const chunk = newLessons.slice(i, i + 200);
      const rows = await tx.insert(yogaLessons).values(chunk).onConflictDoNothing().returning({ id: yogaLessons.id });
      summary.lessons.inserted += rows.length;
      summary.lessons.skipped += chunk.length - rows.length;
    }

    // Price options only for courses created above; an existing course's options belong to the admin and are
    // never inserted, matched or updated, even with --force.
    const toInsert = priceOptionsToInsert(plan, createdCourses);
    for (const o of toInsert) {
      const courseId = courseIds.get(o.courseSlug);
      if (!courseId) throw new Error(`Price option ${o.label} for ${o.courseSlug}: unknown course`);
      const { courseSlug: _unused, ...rest } = o;
      await tx.insert(yogaPriceOptions).values({ ...rest, courseId });
      summary.priceOptions.inserted++;
    }
    summary.priceOptions.skipped = plan.priceOptions.length - toInsert.length;
  });
  // Close the connection so the process can exit on its own.
  await db.$client.end();
  return summary;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  args.delete('--'); // pnpm forwards a literal `--`
  const unknown = [...args].filter((a) => !['--dry-run', '--force', '--yes'].includes(a));
  if (unknown.length) {
    console.error(`Unknown option: ${unknown.join(' ')}. Use --dry-run, --yes and/or --force.`);
    process.exit(2);
  }
  const plan = buildSeedPlan(JSON.parse(readFileSync(CATALOG_PATH, 'utf8')) as Catalog);

  if (args.has('--dry-run')) {
    printSummary('Dry run (no database opened):', dryRunSummary(plan), 'would write');
    return;
  }

  const { config } = await import('dotenv');
  config({ path: resolve(HERE, '../../../.env') });
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Put it in the root .env or the environment, then run again.');
    process.exit(1);
  }
  console.log(`Target: ${describeTarget(process.env.DATABASE_URL)}`);
  if (!args.has('--yes')) {
    printSummary('Would write at most (existing rows are skipped):', dryRunSummary(plan), 'would write');
    console.log('Nothing written. Re-run with --yes to write.');
    return;
  }
  const summary = await write(plan, args.has('--force'));
  printSummary(args.has('--force') ? 'Seeded (--force):' : 'Seeded:', summary);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
