import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

// Load the monorepo-root .env BEFORE importing anything that reads env.
config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../../.env') });

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { resolveCatalogProfile } from '@store/core';
import * as schema from './schema';
import { createWooClient, parseSnapshot } from './woocommerce/client';
import { mapCatalogue } from './woocommerce/map';
import { buildPlan } from './woocommerce/plan';
import { buildRedirects, checkPathPattern, redirectsToCsv, type RedirectOptions } from './woocommerce/redirects';
import { consoleCounts, redirectSources, renderSummary, stockTemplateCsv } from './woocommerce/report';
import { applyCatalogue, loadExistingState, queryFor, type VariantDefaults } from './woocommerce/db';
import { EMPTY_STATE, type ExistingState, type ImportStatus, type WooSnapshot } from './woocommerce/types';

const USAGE = `Import a WooCommerce catalogue (products, variants, categories, images) and build a redirect map.

  pnpm --filter @store/db import:woocommerce --url https://shop.example.com [options]
  pnpm --filter @store/db import:woocommerce --from-file ./out/woocommerce-import/source.json [options]

Options
  --url <https url>        Store to read through its public Store API (https only).
  --from-file <path>       Read a saved snapshot instead (source.json from an earlier run).
  --out <dir>              Where plan.json, redirects.csv, stock-template.csv, summary.md and
                           source.json go. Default ./out/woocommerce-import (git-ignored: the
                           files hold the client's catalogue and must not be committed).
  --apply                  Write to the database (DATABASE_URL). Without it this is a dry run.
  --status draft|active    Status for imported products and collections. Default draft.
  --no-db                  Plan against an empty store; never connect to a database.
  --product-path <p>       New product URL pattern. Default /products/{handle}.
  --collection-path <p>    New collection URL pattern. Default /collections/{handle}.
  --trailing-slash <m>     keep | strip | both (old URLs with and without the slash). Default both.
  -h, --help               Show this help.
`;

class UsageError extends Error {}

function fail(message: string): never {
  throw new UsageError(message);
}

function requireHttpsUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    fail(`--url is not a valid URL: ${raw}`);
  }
  if (u.protocol !== 'https:') fail('--url must use https://');
  if (u.username || u.password) fail('--url must not contain credentials');
  if (u.search || u.hash) fail('--url must be the store root, without a query or fragment');
  return u.toString();
}

async function main(argv: string[]): Promise<number> {
  const { values } = parseArgs({
    args: argv,
    strict: true,
    allowPositionals: false,
    options: {
      url: { type: 'string' },
      'from-file': { type: 'string' },
      out: { type: 'string' },
      apply: { type: 'boolean', default: false },
      status: { type: 'string', default: 'draft' },
      'no-db': { type: 'boolean', default: false },
      'product-path': { type: 'string' },
      'collection-path': { type: 'string' },
      'trailing-slash': { type: 'string', default: 'both' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  if (!!values.url === !!values['from-file']) fail('Give exactly one of --url or --from-file.');
  const url = values.url ? requireHttpsUrl(values.url) : null;
  const status = values.status as ImportStatus;
  if (status !== 'draft' && status !== 'active') fail('--status must be draft or active');
  const trailingSlash = values['trailing-slash'] as RedirectOptions['trailingSlash'];
  if (trailingSlash !== 'keep' && trailingSlash !== 'strip' && trailingSlash !== 'both') fail('--trailing-slash must be keep, strip or both');
  for (const flag of ['product-path', 'collection-path'] as const) {
    const v = values[flag];
    const problem = v === undefined ? null : checkPathPattern(v);
    if (problem) fail(`--${flag} ${problem}`);
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const useDb = !values['no-db'] && !!databaseUrl;
  if (values.apply && values['no-db']) fail('--apply writes to the database; it cannot be combined with --no-db.');
  if (values.apply && !databaseUrl) fail('--apply needs DATABASE_URL (root .env).');

  // pnpm runs package scripts from the package folder; resolve paths from where the operator ran it.
  const cwd = process.env.INIT_CWD || process.cwd();
  const outDir = resolve(cwd, values.out ?? 'out/woocommerce-import');

  // 1. Read the catalogue.
  let snapshot: WooSnapshot;
  if (url) {
    console.log(`Reading ${url} through the WooCommerce Store API…`);
    const client = createWooClient({ baseUrl: url, log: (m) => console.log(`  ${m}`) });
    snapshot = await client.fetchSnapshot();
    console.log(`  ${client.requestCount()} requests`);
  } else {
    const file = resolve(cwd, values['from-file']!);
    snapshot = parseSnapshot(await readFile(file, 'utf8'));
    console.log(`Read snapshot ${file}`);
  }
  console.log(
    `  ${snapshot.products.length} products, ${snapshot.variations.length} variations, ${snapshot.categories.length} categories`,
  );

  // 2. Map to engine rows.
  const catalogue = mapCatalogue(snapshot, { currency: 'INR', defaultVendor: process.env.BRAND_NAME?.trim() || null });
  const profile = resolveCatalogProfile(process.env.CATALOG_PROFILE, process.env.CATALOG_PROFILE_JSON);
  const [lengthCm, breadthCm, heightCm] = profile.defaults.parcelCm;
  const variantDefaults: VariantDefaults = {
    weightGrams: profile.defaults.weightGrams,
    lengthCm,
    breadthCm,
    heightCm,
    trackBatches: profile.defaults.trackBatches ?? false,
  };

  // 3. Compare with the database when there is one (read-only here).
  const sql = useDb ? postgres(databaseUrl!, { prepare: false, max: 1 }) : null;
  try {
    const db = sql ? drizzle(sql, { schema }) : null;
    let existing: ExistingState = EMPTY_STATE;
    if (db) {
      existing = await db.transaction((tx) => loadExistingState(tx, queryFor(catalogue)));
      console.log(`Compared with the database: ${existing.products.length} matching products, ${existing.collections.length} matching collections`);
    } else {
      console.log('No database read: planning against an empty store.');
    }

    // 4. Plan, redirects and reports.
    const redirectOpts: RedirectOptions = {
      productPath: values['product-path'],
      collectionPath: values['collection-path'],
      trailingSlash,
    };
    const plan = buildPlan({
      catalogue,
      existing,
      comparedWith: db ? 'database' : 'none',
      source: { url: snapshot.source.url, fetchedAt: snapshot.source.fetchedAt },
      options: { status },
      redirects: (products, collections) => buildRedirects(redirectSources(products, collections), redirectOpts),
    });

    await mkdir(outDir, { recursive: true });
    const files: [string, string][] = [
      ['source.json', JSON.stringify(snapshot, null, 2)],
      ['plan.json', JSON.stringify({ ...plan, catalogueProfile: profile.id, newVariantDefaults: variantDefaults }, null, 2)],
      ['redirects.csv', redirectsToCsv(plan.redirects)],
      ['stock-template.csv', stockTemplateCsv(plan)],
      ['summary.md', renderSummary(plan)],
    ];
    for (const [name, body] of files) await writeFile(resolve(outDir, name), body, 'utf8');

    console.log('');
    console.log(consoleCounts(plan));
    console.log('');
    console.log(`Wrote ${files.map(([n]) => n).join(', ')} to ${outDir}`);

    if (!values.apply) {
      console.log('Dry run: nothing was written to the database. Review summary.md and plan.json, then re-run with --apply.');
      return 0;
    }

    // 5. Apply: collections, then one transaction per product, re-planned against fresh rows.
    console.log('');
    console.log(`Applying (new products as ${status})…`);
    const result = await applyCatalogue(db!, catalogue, { status, variantDefaults, log: (m) => console.log(`  ${m}`) });
    await writeFile(resolve(outDir, 'apply-result.json'), JSON.stringify(result, null, 2), 'utf8');
    const r = result.products;
    console.log('');
    console.log(`Collections written: ${result.collections.written}`);
    console.log(`Products: ${r.created} created, ${r.updated} updated, ${r.unchanged} unchanged, ${r.skipped} skipped, ${r.failed.length} failed`);
    if (!result.stockLocation) console.log('No active location: add one in the admin before importing stock.');
    console.log('Next: fill stock-template.csv and import it in the admin (Inventory → Import), then load redirects.csv into the storefront.');
    return r.failed.length ? 1 : 0;
  } finally {
    await sql?.end();
  }
}

main(process.argv.slice(2))
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    if (err instanceof UsageError || (err as { code?: string })?.code?.startsWith?.('ERR_PARSE_ARGS')) {
      console.error(`${(err as Error).message}\n\n${USAGE}`);
      process.exit(2);
    }
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
