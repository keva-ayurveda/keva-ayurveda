import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import { dirname, relative, resolve } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
// Load the monorepo-root .env BEFORE anything reads env.
config({ path: resolve(REPO_ROOT, '.env') });

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createHttp, createWpClient, parseSnapshot } from './client';
import { decideAction, loadExisting, openDb, upsertTerms, writePost, type ExistingPost, type PostAction } from './db';
import { applyImageUrls, createStorage, measureUnknownSizes, planImages, publicMediaBase, publicUrlFor, type EnsureResult } from './images';
import { legacyPathOf, mapSnapshot, siteHosts } from './map';
import { buildPlan } from './plan';
import { buildRedirects, checkOldUrls, parseOldUrlLines, parseRedirectFile, redirectsToJson, renamedPaths, type Redirect } from './redirects';
import { consoleCounts, renderSummary } from './report';
import type { MappedPost, PostStatus, WpSnapshot } from './types';

const DEFAULT_REDIRECTS = resolve(REPO_ROOT, 'apps/storefront/src/content/redirects.json');

const USAGE = `Import WordPress posts, categories, tags and images into the blog tables, and write the redirect file.

  pnpm import:wordpress --url https://www.example.com [options]              (dry run)
  pnpm import:wordpress --from-file ./out/wordpress-import/source.json --apply

Options
  --url <https root>       WordPress site to read through its public REST API (https only).
  --from-file <path>       Read a saved snapshot instead (source.json from an earlier run).
  --out <dir>              Where source.json, plan.json, summary.md and apply-result.json go.
                           Default ./out/wordpress-import (git-ignored).
  --old-urls <file>        Old post URLs, one per line. Each is requested from WordPress without
                           following redirects; one that 301s to a current post gets a redirect.
                           The results are saved in source.json and reused by --from-file.
  --redirects-out <path>   Redirect file to write. Default apps/storefront/src/content/redirects.json.
  --status <s>             draft | published: status of newly created posts. Default published.
  --no-db                  Do not read the database; plan as if it were empty.
  --skip-images            Do not upload images; image URLs keep pointing at WordPress.
  --force                  With --apply: rewrite every post, also ones WordPress has not changed.
  --apply                  Upload images and write to the database. Needs DATABASE_URL, and
                           SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY unless --skip-images.
                           Without it nothing is written anywhere except the files above.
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
  if (u.search || u.hash) fail('--url must be the site root, without a query or fragment');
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
      'old-urls': { type: 'string' },
      'redirects-out': { type: 'string' },
      status: { type: 'string', default: 'published' },
      'no-db': { type: 'boolean', default: false },
      'skip-images': { type: 'boolean', default: false },
      force: { type: 'boolean', default: false },
      apply: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }

  if (!!values.url === !!values['from-file']) fail('Give exactly one of --url or --from-file.');
  const url = values.url ? requireHttpsUrl(values.url) : null;
  const status = values.status as PostStatus;
  if (status !== 'draft' && status !== 'published') fail('--status must be draft or published');
  const apply = values.apply;
  const skipImages = values['skip-images'];
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (apply && values['no-db']) fail('--apply writes to the database; it cannot be combined with --no-db.');
  if (apply && !databaseUrl) fail('--apply needs DATABASE_URL (root .env).');
  const useDb = !values['no-db'] && !!databaseUrl;
  const publicBase = publicMediaBase(process.env);
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (apply && !skipImages && (!supabaseUrl || !serviceRoleKey || !publicBase)) {
    fail('--apply uploads images and needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (root .env). Use --skip-images to leave them on WordPress.');
  }

  // pnpm runs package scripts from the package folder; resolve paths from where the operator ran it.
  const cwd = process.env.INIT_CWD || process.cwd();
  const outDir = resolve(cwd, values.out ?? 'out/wordpress-import');
  const redirectsFile = values['redirects-out'] ? resolve(cwd, values['redirects-out']) : DEFAULT_REDIRECTS;
  const log = (m: string) => console.log(`  ${m}`);
  const http = createHttp({ log });

  // 1. Read WordPress, or a saved snapshot.
  let snapshot: WpSnapshot;
  if (url) {
    console.log(`Reading ${url} through the WordPress REST API…`);
    snapshot = await createWpClient({ baseUrl: url, http, log }).fetchSnapshot();
  } else {
    const file = resolve(cwd, values['from-file']!);
    snapshot = parseSnapshot(await readFile(file, 'utf8'));
    console.log(`Read snapshot ${file}`);
  }
  console.log(`  ${snapshot.posts.length} posts, ${snapshot.categories.length} categories, ${snapshot.tags.length} tags, ${snapshot.media.length} featured images`);
  const hosts = siteHosts(snapshot.source.url);
  const origin = new URL(snapshot.source.url).origin;

  // 2. Old URLs: where does WordPress send them today? (HEAD requests; reads only.)
  let rejectedLines: string[] = [];
  if (values['old-urls']) {
    const parsed = parseOldUrlLines(await readFile(resolve(cwd, values['old-urls']), 'utf8'), hosts);
    rejectedLines = parsed.rejected;
    console.log(`Checking ${parsed.urls.length} old URLs against ${origin}…`);
    const postPaths = new Set(snapshot.posts.map((p) => legacyPathOf(p.link)));
    snapshot.oldUrlChecks = await checkOldUrls(parsed.urls, origin, hosts, postPaths, http, log);
  }

  // 3. Map to blog rows (pure).
  const blog = mapSnapshot(snapshot, renamedPaths(snapshot.oldUrlChecks));

  // 4. Images: plan only. Uploads happen in step 7, under --apply.
  const imagePlan = planImages(blog.posts, snapshot.media, hosts);
  if (!skipImages && !apply) {
    const unknown = imagePlan.images.filter((i) => i.bytes === null).length;
    if (unknown) console.log(`Asking WordPress for the size of ${unknown} images…`);
    await measureUnknownSizes(imagePlan.images, http);
  }
  const plannedUrls = new Map<string, string>();
  if (!skipImages && publicBase) {
    for (const i of imagePlan.images) if (!i.problem) plannedUrls.set(i.sourceUrl, publicUrlFor(publicBase, i.objectPath));
  }

  // 5. Compare with the database when there is one (read-only).
  let existing = new Map<string, ExistingPost>();
  let comparedWith: 'database' | 'none' = 'none';
  const db = useDb ? await openDb() : null;
  if (db) {
    try {
      existing = await loadExisting(db);
      comparedWith = 'database';
      console.log(`Compared with the database: ${existing.size} posts already imported.`);
    } catch (err) {
      if (apply) throw err;
      console.log(`Could not read blog_posts (${err instanceof Error ? err.message.split('\n')[0] : String(err)}); planning against an empty blog.`);
    }
  } else {
    console.log('No database read: planning against an empty blog.');
  }
  const actions = new Map<string, PostAction>(blog.posts.map((p) => [p.sourceId, decideAction(existing.get(p.sourceId), p.modifiedAt, values.force)]));

  // 6. Redirect file and reports.
  let existingRedirects: Redirect[] = [];
  try {
    existingRedirects = parseRedirectFile(await readFile(redirectsFile, 'utf8'));
  } catch (err) {
    if ((err as { code?: string }).code !== 'ENOENT') throw err;
  }
  const redirects = buildRedirects(blog.posts, snapshot.oldUrlChecks, existingRedirects);
  const plan = buildPlan({
    snapshot,
    blog,
    posts: blog.posts.map((p) => applyImageUrls(p, plannedUrls)),
    actions,
    images: { publicBase: skipImages ? null : publicBase, items: imagePlan.images, external: imagePlan.external },
    redirects,
    redirectsFile: relative(REPO_ROOT, redirectsFile),
    oldUrls: snapshot.oldUrlChecks ? { checked: snapshot.oldUrlChecks.length, rejectedLines, results: snapshot.oldUrlChecks } : null,
    options: { status, skipImages, force: values.force, comparedWith },
  });

  await mkdir(outDir, { recursive: true });
  const files: [string, string][] = [
    ['source.json', JSON.stringify(snapshot, null, 2)],
    ['plan.json', JSON.stringify(plan, null, 2)],
    ['summary.md', renderSummary(plan)],
  ];
  for (const [name, body] of files) await writeFile(resolve(outDir, name), body, 'utf8');
  await mkdir(dirname(redirectsFile), { recursive: true });
  await writeFile(redirectsFile, redirectsToJson(redirects.redirects), 'utf8');

  console.log('');
  console.log(consoleCounts(plan));
  console.log('');
  console.log(`Wrote ${files.map(([n]) => n).join(', ')} to ${outDir}`);
  console.log(`Wrote ${redirects.redirects.length} redirects to ${redirectsFile}`);

  if (!apply) {
    console.log('Dry run: nothing was uploaded or written to the database. Review summary.md and plan.json, then re-run with --from-file and --apply.');
    return 0;
  }

  // 7. Apply: terms first, then per post its images and one transaction.
  console.log('');
  console.log(`Applying (new posts as ${status})…`);
  const terms = await upsertTerms(db!, blog.categories, blog.tags);
  log(`categories: ${terms.categoriesCreated} created; tags: ${terms.tagsCreated} created`);

  const storage = skipImages ? null : createStorage({ supabaseUrl: supabaseUrl!, serviceRoleKey: serviceRoleKey!, publicBase: publicBase!, http });
  const imagesByPost = new Map<string, typeof imagePlan.images>();
  for (const image of imagePlan.images) for (const slug of image.posts) imagesByPost.set(slug, [...(imagesByPost.get(slug) ?? []), image]);

  const result = {
    appliedAt: new Date().toISOString(),
    status,
    terms: { categoriesCreated: terms.categoriesCreated, tagsCreated: terms.tagsCreated },
    posts: { created: 0, updated: 0, unchanged: 0, failed: [] as { sourceId: string; slug: string; error: string }[] },
    images: { uploaded: 0, alreadyThere: 0, failed: [] as { sourceUrl: string; posts: string[]; reason: string }[] },
  };
  const imageResults = new Map<string, EnsureResult>();

  for (const post of blog.posts) {
    if (actions.get(post.sourceId) === 'unchanged') {
      result.posts.unchanged++;
      continue;
    }
    try {
      let toWrite: MappedPost = post;
      if (storage) {
        const urls = new Map<string, string>();
        for (const image of imagesByPost.get(post.slug) ?? []) {
          const first = !imageResults.has(image.sourceUrl);
          const r = await storage.ensure(image);
          imageResults.set(image.sourceUrl, r);
          if (r.status === 'failed') {
            if (first) {
              result.images.failed.push({ sourceUrl: image.sourceUrl, posts: image.posts, reason: r.reason });
              log(`image failed: ${image.sourceUrl} (${r.reason})`);
            }
            continue;
          }
          if (first) result.images[r.status === 'uploaded' ? 'uploaded' : 'alreadyThere']++;
          urls.set(image.sourceUrl, r.url);
        }
        toWrite = applyImageUrls(post, urls);
      }
      const action = await writePost(db!, toWrite, terms, { status, force: values.force });
      result.posts[action === 'create' ? 'created' : action === 'update' ? 'updated' : 'unchanged']++;
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      result.posts.failed.push({ sourceId: post.sourceId, slug: post.slug, error });
      log(`post failed: ${post.slug} (${error})`);
    }
  }

  await writeFile(resolve(outDir, 'apply-result.json'), JSON.stringify(result, null, 2), 'utf8');
  const r = result.posts;
  console.log('');
  console.log(`Posts: ${r.created} created, ${r.updated} updated, ${r.unchanged} unchanged, ${r.failed.length} failed`);
  console.log(`Images: ${result.images.uploaded} uploaded, ${result.images.alreadyThere} already there, ${result.images.failed.length} failed`);
  console.log(`Wrote apply-result.json to ${outDir}. Commit ${relative(REPO_ROOT, redirectsFile)} with the import.`);
  return r.failed.length || result.images.failed.length ? 1 : 0;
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
