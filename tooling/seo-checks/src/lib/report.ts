/**
 * Markdown renderers for the two reports. Pure: results in, text out.
 */
import type { Finding } from './compare';
import { type CaseResult, type RedirectSummary, describeChain } from './redirects';
import { mdCell, truncate } from './run';

export interface RedirectReport {
  base: string;
  generatedAt: string;
  redirectsFile: string;
  entries: number;
  fileProblems: string[];
  warnings: string[];
  summary: RedirectSummary;
  ok: boolean;
  results: CaseResult[];
}

const code = (v: string): string => `\`${mdCell(v)}\``;

export function renderRedirectReport(r: RedirectReport): string {
  const s = r.summary;
  const lines: string[] = [];
  lines.push(`# Redirect check: ${r.ok ? 'PASS' : 'FAIL'}`, '');
  lines.push(`- Site tested: ${r.base}`);
  lines.push(`- Redirect file: ${code(r.redirectsFile)} (${r.entries} entries)`);
  lines.push(`- Run at: ${r.generatedAt}`, '');
  lines.push('| | URLs | Failed |', '|---|---:|---:|');
  lines.push(`| Posts in the redirect file (with and without \`/\`) | ${s.mapped.total} | ${s.mapped.failed} |`);
  lines.push(`| Old list, tag, category, author and feed URLs → \`/blog\` | ${s.pattern.total} | ${s.pattern.failed} |`);
  lines.push(`| of which priority URLs | ${s.priority.total} | ${s.priority.failed} |`);
  lines.push(`| Recorded only (no known mapping) | ${s.observed} | n/a |`, '');
  lines.push(
    '**What counts as a pass.** The first response is a `301`, its `Location` is the expected new path on the same ' +
      'site, and that page answers `200` with no further redirect: exactly one hop. A `302`, a `307` or a `308` on a ' +
      'mapped URL is a failure. A `308` is accepted only as the plain trailing-slash clean-up of a path that has no ' +
      'mapping; those URLs are listed under "Recorded only" and never judged.',
    '',
  );

  for (const w of r.warnings) lines.push(`> Warning: ${w}`, '');

  if (r.fileProblems.length > 0) {
    lines.push('## Problems in the redirect file', '');
    for (const p of r.fileProblems) lines.push(`- ${p}`);
    lines.push('');
  }

  const failures = r.results.filter((x) => !x.pass);
  lines.push(`## Failures (${failures.length})`, '');
  if (failures.length === 0) lines.push('None.', '');
  else {
    lines.push('| URL | Expected | What happened | Why it fails |', '|---|---|---|---|');
    for (const f of failures) {
      lines.push(
        `| ${code(f.path)}${f.priority ? ' (priority)' : ''} | ${code(f.expected ?? '')} | ${mdCell(describeChain(f.chain))} | ${mdCell(f.reason)} |`,
      );
    }
    lines.push('');
  }

  if (s.unmappedPriority.length > 0) {
    lines.push(`## Priority URLs with no mapping (${s.unmappedPriority.length})`, '');
    lines.push('These are in the priority file but not in the redirect file and match no pattern rule. Check that none is an old post.', '');
    for (const p of s.unmappedPriority) lines.push(`- ${code(p)}`);
    lines.push('');
  }

  const observed = r.results.filter((x) => x.kind === 'observe');
  if (observed.length > 0) {
    lines.push(`## Recorded only (${observed.length})`, '', '| URL | Status chain | Notes |', '|---|---|---|');
    for (const o of observed) lines.push(`| ${code(o.path)} | ${mdCell(describeChain(o.chain))} | ${mdCell(o.notes.join('; '))} |`);
    lines.push('');
  }

  const passed = r.results.filter((x) => x.pass && x.kind !== 'observe');
  lines.push(`## Passed (${passed.length})`, '');
  if (passed.length > 0) {
    lines.push('<details><summary>Show all</summary>', '', '| URL | Result |', '|---|---|');
    for (const p of passed) lines.push(`| ${code(p.path)} | ${mdCell(p.reason)} |`);
    lines.push('', '</details>', '');
  }
  return lines.join('\n');
}

export type ParityStatus = 'pass' | 'fail' | 'alias';

export interface ParityResult {
  from: string;
  to: string;
  oldUrl: string;
  newUrl: string;
  status: ParityStatus;
  /** Set when the pages could not be compared at all (fetch error, non-200). */
  error?: string;
  /** For `alias`: the old URL WordPress redirects this one to. */
  aliasOf?: string;
  findings: Finding[];
  body?: { oldSelector: string | null; newSelector: string | null; oldWords: number; newWords: number };
}

export interface ParityReport {
  oldOrigin: string;
  newOrigin: string;
  generatedAt: string;
  redirectsFile: string;
  ok: boolean;
  summary: {
    pairs: number;
    compared: number;
    passed: number;
    failed: number;
    aliases: number;
    /** Number of posts failing on each field, most common first. */
    failuresByField: Record<string, number>;
  };
  warnings: string[];
  results: ParityResult[];
}

export function summariseParity(results: ParityResult[]): ParityReport['summary'] {
  const counts = new Map<string, number>();
  for (const r of results) {
    if (r.status !== 'fail') continue;
    const fields = r.error ? ['could not compare'] : [...new Set(r.findings.filter((f) => f.severity === 'fail').map((f) => f.field))];
    for (const f of fields) counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  const aliases = results.filter((r) => r.status === 'alias').length;
  return {
    pairs: results.length,
    compared: results.length - aliases,
    passed: results.filter((r) => r.status === 'pass').length,
    failed: results.filter((r) => r.status === 'fail').length,
    aliases,
    failuresByField: Object.fromEntries([...counts.entries()].sort((a, b) => b[1] - a[1])),
  };
}

const LABEL: Record<Finding['severity'], string> = { fail: 'DIFFERENT', expected: 'expected change', info: 'note' };

function findingLine(f: Finding): string[] {
  const out = [`- **${LABEL[f.severity]}** \`${f.field}\`: ${f.message}`];
  if (f.old !== undefined) out.push(`  - old: ${code(truncate(f.old))}`);
  if (f.new !== undefined) out.push(`  - new: ${code(truncate(f.new))}`);
  return out;
}

export function renderParityReport(r: ParityReport): string {
  const s = r.summary;
  const lines: string[] = [];
  lines.push(`# SEO parity check: ${r.ok ? 'PASS' : 'FAIL'}`, '');
  lines.push(`- Old site: ${r.oldOrigin}`, `- New site: ${r.newOrigin}`);
  lines.push(`- Redirect file: ${code(r.redirectsFile)}`, `- Run at: ${r.generatedAt}`, '');
  lines.push(`**${s.passed} of ${s.compared} posts match.** ${s.failed} differ.` + (s.aliases ? ` ${s.aliases} old URLs are renamed-post aliases and were skipped.` : ''), '');
  for (const w of r.warnings) lines.push(`> Warning: ${w}`, '');

  const fields = Object.entries(s.failuresByField);
  if (fields.length > 0) {
    lines.push('## What differs most', '', '| Field | Posts |', '|---|---:|');
    for (const [field, n] of fields) lines.push(`| \`${field}\` | ${n} |`);
    lines.push('');
  }

  lines.push(
    'How to read an entry: **DIFFERENT** must be fixed before launch. **expected change** is a difference the plan ' +
      'intends (the canonical moves to the new URL; an h1 typed inside an old post body becomes an h2). **note** is ' +
      'for information and never fails the run. Long values are cut short here; the JSON report has them in full.',
    '',
  );

  const failed = r.results.filter((x) => x.status === 'fail');
  lines.push(`## Posts that differ (${failed.length})`, '');
  if (failed.length === 0) lines.push('None.', '');
  for (const p of failed) {
    lines.push(`### ${p.to}`, '', `- old: ${p.oldUrl}`, `- new: ${p.newUrl}`);
    if (p.body) {
      lines.push(`- body: old ${code(p.body.oldSelector ?? 'not found')} ${p.body.oldWords} words · new ${code(p.body.newSelector ?? 'not found')} ${p.body.newWords} words`);
    }
    lines.push('');
    if (p.error) lines.push(`- **DIFFERENT** could not compare: ${p.error}`);
    const order = { fail: 0, expected: 1, info: 2 } as const;
    for (const f of [...p.findings].sort((a, b) => order[a.severity] - order[b.severity])) lines.push(...findingLine(f));
    lines.push('');
  }

  const passed = r.results.filter((x) => x.status === 'pass');
  lines.push(`## Posts that match (${passed.length})`, '');
  for (const p of passed) {
    const notes = p.findings.map((f) => `${LABEL[f.severity]}: ${f.message}`);
    lines.push(`- ${code(p.to)}: pass${p.body ? ` (${p.body.newWords} words)` : ''}`);
    for (const n of notes) lines.push(`  - ${mdCell(truncate(n, 200))}`);
  }
  lines.push('');

  const aliases = r.results.filter((x) => x.status === 'alias');
  if (aliases.length > 0) {
    lines.push(`## Renamed-post aliases, skipped (${aliases.length})`, '');
    lines.push('WordPress already redirects these old URLs to another old URL that is compared above.', '');
    for (const a of aliases) lines.push(`- ${code(a.from)} → ${code(a.aliasOf ?? '')}`);
    lines.push('');
  }
  return lines.join('\n');
}
