/**
 * check-redirects: requests every old URL on the new site and proves each one is a single 301 to a 200 page.
 * Read-only (GET requests). See README.md.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  type CaseResult,
  type FetchHop,
  buildCases,
  describeChain,
  evaluateChain,
  followChain,
  parseUrlList,
  summarise,
  validateEntries,
} from './lib/redirects';
import { type RedirectReport, renderRedirectReport } from './lib/report';
import { DEFAULT_REDIRECTS, get, mapPool, normaliseOrigin, parseIntFlag, resolvePath, writeReports } from './lib/run';

const HELP = `check-redirects: every old URL must be one 301 to a page that answers 200.

  --base <origin>       new site to test, e.g. https://staging.example.com   (required)
  --redirects <file>    redirects.json            (default: apps/storefront/src/content/redirects.json)
  --urls <file>         extra old URLs or paths, one per line; unknown ones are recorded, not judged
  --priority <file>     paths to test first, one per line (e.g. the posts with the most clicks)
  --concurrency <n>     parallel requests         (default 4)
  --delay <ms>          pause before each request (default 0)
  --out <dir>           report directory          (default ./out/seo-checks)
  --allow-empty         do not fail when the redirect file has no entries
`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      redirects: { type: 'string' },
      urls: { type: 'string' },
      priority: { type: 'string' },
      concurrency: { type: 'string' },
      delay: { type: 'string' },
      out: { type: 'string' },
      'allow-empty': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
    strict: true,
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (!values.base) throw new Error('--base is required (the new site origin). Run with --help for usage.');

  const base = normaliseOrigin(values.base, '--base');
  const concurrency = parseIntFlag(values.concurrency, '--concurrency', { fallback: 4, min: 1, max: 16 });
  const delayMs = parseIntFlag(values.delay, '--delay', { fallback: 0, min: 0, max: 10_000 });
  const redirectsFile = values.redirects ? resolvePath(values.redirects) : DEFAULT_REDIRECTS;
  const outDir = resolvePath(values.out ?? 'out/seo-checks');

  const { entries, problems } = validateEntries(JSON.parse(await readFile(redirectsFile, 'utf8')));
  const extra = values.urls ? parseUrlList(await readFile(resolvePath(values.urls), 'utf8')) : [];
  const priority = values.priority ? parseUrlList(await readFile(resolvePath(values.priority), 'utf8')) : [];

  const warnings: string[] = [];
  if (entries.length === 0) {
    warnings.push(
      'The redirect file has no entries, so no post URL was tested. Only the built-in list/tag/category rules were checked.' +
        (values['allow-empty'] ? '' : ' This counts as a failure; pass --allow-empty to accept it.'),
    );
  }

  const cases = buildCases(entries, extra, priority);
  console.log(`check-redirects: ${cases.length} URLs against ${base} (${entries.length} redirect entries, concurrency ${concurrency})`);

  // The with-slash and without-slash form of a post share one target; request each URL once.
  const cache = new Map<string, ReturnType<FetchHop>>();
  const fetchHop: FetchHop = (url) => {
    let hit = cache.get(url);
    if (!hit) {
      hit = get(url, { redirect: 'manual', delayMs }).then((r) => ({ status: r.status, location: r.location }));
      cache.set(url, hit);
    }
    return hit;
  };

  const results: CaseResult[] = await mapPool(
    cases,
    concurrency,
    async (c) => {
      const url = `${base}${c.path}`;
      const chain = await followChain(url, fetchHop);
      return { ...c, url, chain, ...evaluateChain(c, chain, base) };
    },
    (done, total) => {
      if (done % 50 === 0 || done === total) console.log(`  ${done}/${total}`);
    },
  );

  const summary = summarise(results);
  const ok = summary.failed === 0 && problems.length === 0 && (entries.length > 0 || values['allow-empty'] === true);
  const report: RedirectReport = {
    base,
    generatedAt: new Date().toISOString(),
    redirectsFile,
    entries: entries.length,
    fileProblems: problems,
    warnings,
    summary,
    ok,
    results,
  };
  const written = await writeReports(outDir, {
    'redirects-report.md': renderRedirectReport(report),
    'redirects-report.json': `${JSON.stringify(report, null, 2)}\n`,
  });

  console.log('');
  for (const w of warnings) console.log(`WARNING: ${w}`);
  for (const p of problems) console.log(`REDIRECT FILE: ${p}`);
  const failures = results.filter((r) => !r.pass);
  for (const f of failures.slice(0, 20)) console.log(`FAIL ${f.path}\n     ${f.reason}\n     ${describeChain(f.chain)}`);
  if (failures.length > 20) console.log(`... and ${failures.length - 20} more failures (see the report)`);
  if (summary.unmappedPriority.length > 0) {
    console.log(`WARNING: ${summary.unmappedPriority.length} priority URL(s) have no mapping (listed in the report)`);
  }
  console.log(
    `\nPosts: ${summary.mapped.total - summary.mapped.failed}/${summary.mapped.total} pass · ` +
      `list/tag/category rules: ${summary.pattern.total - summary.pattern.failed}/${summary.pattern.total} pass · ` +
      `priority: ${summary.priority.total - summary.priority.failed}/${summary.priority.total} pass · ` +
      `recorded only: ${summary.observed}`,
  );
  console.log(`Result: ${ok ? 'PASS' : 'FAIL'}`);
  for (const w of written) console.log(`Report: ${w}`);
  return ok ? 0 : 1;
}

main().then(
  (exitCode) => {
    process.exitCode = exitCode;
  },
  (err: unknown) => {
    console.error(`check-redirects: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 2;
  },
);
