/**
 * seo-parity: fetches each old post and its new page and compares what a search engine reads.
 * Read-only (GET requests). See README.md.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { comparePages, hasFailure } from './lib/compare';
import { extractPage } from './lib/extract';
import { type RedirectEntry, stripTrailingSlash, validateEntries } from './lib/redirects';
import { type ParityReport, type ParityResult, renderParityReport, summariseParity } from './lib/report';
import { DEFAULT_REDIRECTS, get, mapPool, normaliseOrigin, parseIntFlag, resolvePath, writeReports } from './lib/run';

const HELP = `seo-parity: each new post page must carry the same SEO content as its WordPress page.

  --new <origin>        new site, e.g. https://staging.example.com          (required)
  --old <origin>        old site                  (default https://www.kevaayurveda.com)
  --redirects <file>    redirects.json: old path → new path
                                                  (default: apps/storefront/src/content/redirects.json)
  --limit <n>           compare only the first n pairs
  --only <text>         compare only pairs whose old or new path contains this text
  --concurrency <n>     posts compared in parallel (default 3)
  --delay <ms>          pause before each request  (default 250)
  --out <dir>           report directory           (default ./out/seo-checks)
  --allow-empty         do not fail when there is nothing to compare
`;

/**
 * The parity check reads the pairs as given: unlike check-redirects it does not require `to` to be
 * /blog/<slug> up front (that is reported per post, under `canonical`), so a self-test that maps a path to
 * itself can run.
 */
function loadPairs(raw: unknown): RedirectEntry[] {
  if (!Array.isArray(raw)) throw new Error('redirects file is not a JSON array');
  const pairs: RedirectEntry[] = [];
  for (const item of raw as unknown[]) {
    const rec = item as { from?: unknown; to?: unknown } | null;
    if (!rec || typeof rec.from !== 'string' || typeof rec.to !== 'string' || !rec.from.startsWith('/') || !rec.to.startsWith('/')) {
      throw new Error(`redirects file: every entry must be { "from": "/path", "to": "/path" } (got ${JSON.stringify(item)})`);
    }
    pairs.push({ from: rec.from, to: rec.to });
  }
  return pairs;
}

async function comparePair(
  pair: RedirectEntry,
  oldOrigin: string,
  newOrigin: string,
  knownFrom: Set<string>,
  delayMs: number,
): Promise<ParityResult> {
  const oldUrl = `${oldOrigin}${stripTrailingSlash(pair.from)}/`;
  const newUrl = `${newOrigin}${pair.to}`;
  const result: ParityResult = { from: pair.from, to: pair.to, oldUrl, newUrl, status: 'fail', findings: [] };
  try {
    const oldRes = await get(oldUrl, { redirect: 'follow', wantBody: true, delayMs });
    const finalPath = stripTrailingSlash(new URL(oldRes.url).pathname);
    const redirected = finalPath !== stripTrailingSlash(pair.from);
    if (redirected && knownFrom.has(finalPath)) {
      return { ...result, status: 'alias', aliasOf: finalPath };
    }
    if (oldRes.status !== 200) return { ...result, error: `old URL returns ${oldRes.status}` };

    // The new page must answer 200 itself: a redirect here would be a second hop after the 301.
    const newRes = await get(newUrl, { redirect: 'manual', wantBody: true, delayMs });
    if (newRes.status !== 200) {
      return { ...result, error: `new URL returns ${newRes.status}${newRes.location ? ` → ${newRes.location}` : ''}, expected 200` };
    }

    const oldPage = extractPage(oldRes.body);
    const newPage = extractPage(newRes.body);
    const findings = comparePages(oldPage, newPage, {
      oldUrl: oldRes.url,
      newOrigin,
      newPath: pair.to,
      newRobotsHeader: newRes.robotsHeader,
    });
    if (redirected) {
      findings.push({ field: 'old-url', severity: 'info', message: `WordPress redirects the old URL to ${oldRes.url}; that page was compared` });
    }
    return {
      ...result,
      status: hasFailure(findings) ? 'fail' : 'pass',
      findings,
      body: {
        oldSelector: oldPage.body.selector,
        newSelector: newPage.body.selector,
        oldWords: oldPage.body.wordCount,
        newWords: newPage.body.wordCount,
      },
    };
  } catch (err) {
    return { ...result, error: `request failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      old: { type: 'string' },
      new: { type: 'string' },
      redirects: { type: 'string' },
      limit: { type: 'string' },
      only: { type: 'string' },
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
  if (!values.new) throw new Error('--new is required (the new site origin). Run with --help for usage.');

  const oldOrigin = normaliseOrigin(values.old ?? 'https://www.kevaayurveda.com', '--old');
  const newOrigin = normaliseOrigin(values.new, '--new');
  const concurrency = parseIntFlag(values.concurrency, '--concurrency', { fallback: 3, min: 1, max: 8 });
  const delayMs = parseIntFlag(values.delay, '--delay', { fallback: 250, min: 0, max: 10_000 });
  const limit = values.limit === undefined ? undefined : parseIntFlag(values.limit, '--limit', { fallback: 0, min: 1, max: 100_000 });
  const redirectsFile = values.redirects ? resolvePath(values.redirects) : DEFAULT_REDIRECTS;
  const outDir = resolvePath(values.out ?? 'out/seo-checks');

  const all = loadPairs(JSON.parse(await readFile(redirectsFile, 'utf8')));
  const knownFrom = new Set(all.map((p) => stripTrailingSlash(p.from)));
  let pairs = values.only ? all.filter((p) => p.from.includes(values.only!) || p.to.includes(values.only!)) : all;
  if (limit !== undefined) pairs = pairs.slice(0, limit);

  const warnings: string[] = [];
  const fileProblems = validateEntries(all).problems;
  if (fileProblems.length > 0) {
    warnings.push(`The redirect file has ${fileProblems.length} problem(s); run check-redirects for the list. First: ${fileProblems[0]}`);
  }
  if (pairs.length === 0) {
    warnings.push(
      (all.length === 0 ? 'The redirect file has no entries' : `No pair matches --only "${values.only ?? ''}"`) +
        ', so nothing was compared.' +
        (values['allow-empty'] ? '' : ' This counts as a failure; pass --allow-empty to accept it.'),
    );
  }

  console.log(`seo-parity: ${pairs.length} posts, ${oldOrigin} vs ${newOrigin} (concurrency ${concurrency}, delay ${delayMs} ms)`);
  const results = await mapPool(
    pairs,
    concurrency,
    (pair) => comparePair(pair, oldOrigin, newOrigin, knownFrom, delayMs),
    (done, total) => {
      if (done % 20 === 0 || done === total) console.log(`  ${done}/${total}`);
    },
  );

  const summary = summariseParity(results);
  const ok = summary.failed === 0 && (pairs.length > 0 || values['allow-empty'] === true);
  const report: ParityReport = {
    oldOrigin,
    newOrigin,
    generatedAt: new Date().toISOString(),
    redirectsFile,
    ok,
    summary,
    warnings,
    results,
  };
  const written = await writeReports(outDir, {
    'parity-report.md': renderParityReport(report),
    'parity-report.json': `${JSON.stringify(report, null, 2)}\n`,
  });

  console.log('');
  for (const w of warnings) console.log(`WARNING: ${w}`);
  const failed = results.filter((r) => r.status === 'fail');
  for (const r of failed.slice(0, 15)) {
    const what = r.error ?? [...new Set(r.findings.filter((f) => f.severity === 'fail').map((f) => f.field))].join(', ');
    console.log(`DIFFERENT ${r.to}\n          ${what}`);
  }
  if (failed.length > 15) console.log(`... and ${failed.length - 15} more (see the report)`);
  const byField = Object.entries(summary.failuresByField);
  if (byField.length > 0) console.log(`\nBy field: ${byField.map(([f, n]) => `${f} ×${n}`).join(' · ')}`);
  console.log(`\n${summary.passed}/${summary.compared} posts match · ${summary.failed} differ · ${summary.aliases} aliases skipped`);
  console.log(`Result: ${ok ? 'PASS' : 'FAIL'}`);
  for (const w of written) console.log(`Report: ${w}`);
  return ok ? 0 : 1;
}

main().then(
  (exitCode) => {
    process.exitCode = exitCode;
  },
  (err: unknown) => {
    console.error(`seo-parity: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 2;
  },
);
