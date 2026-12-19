/**
 * Seeds the yoga tables from data/catalog.json.
 *
 *   pnpm --filter yoga-import seed [--dry-run] [--yes] [--force]
 *
 * Existing rows are left alone unless --force is given, and --force refreshes catalogue text only
 * (see the *ForceSet functions in seed-plan.ts): a course's status, price and Aureva course ID are set when the
 * row is created and never changed afterwards. Nothing is ever deleted. A real write needs --yes and prints its target first. All writes run in one transaction. --dry-run prints the counts and never touches
 * the database module.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeTarget } from './db-target.js';
import {
  buildSeedPlan,
  categoryForceSet,
  courseForceSet,
  type SeedCatalog,
  type SeedPlan,
} from './seed-plan.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = resolve(HERE, '../data/catalog.json');

interface Counts {
  inserted: number;
  skipped: number;
  updated: number;
}
type Summary = Record<'categories' | 'courses', Counts>;

const PRICE_RULE = 'Price, status and Aureva course ID are set only on courses created in this run; existing courses keep theirs.';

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
  };
}

async function write(plan: SeedPlan, force: boolean): Promise<Summary> {
  // @store/db opens its connection from DATABASE_URL when first imported, so import it only here.
  const { db, yogaCategories, yogaCourses } = await import('@store/db');
  const { eq } = await import('drizzle-orm');
  const summary: Summary = {
    categories: { inserted: 0, skipped: 0, updated: 0 },
    courses: { inserted: 0, skipped: 0, updated: 0 },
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

    // Courses, keyed by slug.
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
        summary.courses.inserted++;
      } else if (force) {
        await tx.update(yogaCourses).set({ ...courseForceSet(c, categoryId), updatedAt: now }).where(eq(yogaCourses.id, id));
        summary.courses.updated++;
      } else summary.courses.skipped++;
    }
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
  const plan = buildSeedPlan(JSON.parse(readFileSync(CATALOG_PATH, 'utf8')) as SeedCatalog);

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
