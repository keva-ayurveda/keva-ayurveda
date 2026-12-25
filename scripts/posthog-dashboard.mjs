#!/usr/bin/env node
// Create or update the store's PostHog monitoring dashboard from docs/posthog-dashboard.json (docs/analytics.md).
//   node scripts/posthog-dashboard.mjs --dry-run                       # validate the spec, print the plan
//   node --env-file=apps/api/.env scripts/posthog-dashboard.mjs        # create or update in PostHog
//   node --env-file=apps/api/.env scripts/posthog-dashboard.mjs --file docs/posthog-dashboard.json
// Needs POSTHOG_PERSONAL_API_KEY (a personal API key, phx_…, scoped to the project with insight:read,
// insight:write, dashboard:read, dashboard:write) and POSTHOG_PROJECT_ID. POSTHOG_HOST may be the ingest host the
// API already has (us.i.posthog.com → us.posthog.com) or the app host itself; default US.
// Safe to re-run: the dashboard and its insights are matched by name and updated in place; tiles made by hand
// and insights not in the spec are left alone. Nothing is deleted.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const fileIdx = args.indexOf('--file');
const file = fileIdx >= 0 ? args[fileIdx + 1] : 'docs/posthog-dashboard.json';

let spec;
try {
  spec = JSON.parse(readFileSync(file, 'utf8'));
} catch (err) {
  console.error(`Could not read ${file}: ${err.message}`);
  process.exit(1);
}

// ---- Validate the spec before touching anything ----
const problems = [];
if (!spec.dashboard?.name) problems.push('dashboard.name is required');
if (!Array.isArray(spec.sections) || !spec.sections.length) problems.push('sections must be a non-empty array');
const names = new Set();
for (const [si, section] of (spec.sections ?? []).entries()) {
  if (!section.title) problems.push(`sections[${si}].title is required`);
  for (const [ii, insight] of (section.insights ?? []).entries()) {
    const where = `sections[${si}].insights[${ii}]`;
    if (!insight.name) problems.push(`${where}.name is required`);
    else if (names.has(insight.name)) problems.push(`${where}: duplicate name "${insight.name}"`);
    names.add(insight.name);
    const kind = insight.query?.kind;
    if (!['InsightVizNode', 'DataVisualizationNode', 'DataTableNode'].includes(kind)) {
      problems.push(`${where}.query.kind must be InsightVizNode, DataVisualizationNode or DataTableNode (got ${kind})`);
    }
    if (kind === 'InsightVizNode' && !Array.isArray(insight.query.source?.series)) problems.push(`${where}.query.source.series is required`);
  }
}
if (problems.length) {
  console.error(`Spec problems in ${file}:\n  - ${problems.join('\n  - ')}`);
  process.exit(1);
}
const insightCount = spec.sections.reduce((n, s) => n + s.insights.length, 0);
console.log(`Spec: "${spec.dashboard.name}", ${spec.sections.length} sections, ${insightCount} insights.`);

// ---- Connection ----
const key = process.env.POSTHOG_PERSONAL_API_KEY ?? '';
const project = process.env.POSTHOG_PROJECT_ID ?? '';
const host = appHost(process.env.POSTHOG_HOST);

/** The app (API) host for a region: the ingest host of docs/analytics.md with its `.i.` removed. */
function appHost(raw) {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return 'https://us.posthog.com';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace('.i.posthog.com', '.posthog.com').replace('-assets.posthog.com', '.posthog.com');
}

if (!key || !project) {
  if (dryRun) {
    console.log('No POSTHOG_PERSONAL_API_KEY / POSTHOG_PROJECT_ID: dry run from the spec alone.\n');
    printPlan(null, new Map(), new Set());
    process.exit(0);
  }
  console.error('POSTHOG_PERSONAL_API_KEY and POSTHOG_PROJECT_ID are required (see the header of this script).');
  process.exit(1);
}

async function api(method, path, body) {
  const res = await fetch(`${host}/api/projects/${project}${path}`, {
    method,
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 600)}`);
  return text ? JSON.parse(text) : null;
}

/** Every page of a list endpoint. */
async function listAll(path) {
  const out = [];
  let next = `${host}/api/projects/${project}${path}`;
  while (next) {
    const res = await fetch(next, { headers: { authorization: `Bearer ${key}` } });
    const text = await res.text();
    if (!res.ok) throw new Error(`GET ${next} -> ${res.status}: ${text.slice(0, 600)}`);
    const page = JSON.parse(text);
    out.push(...(page.results ?? []));
    next = page.next;
  }
  return out;
}

const dashboardIdsOf = (insight) =>
  insight.dashboard_tiles?.length ? insight.dashboard_tiles.map((t) => t.dashboard_id) : (insight.dashboards ?? []);

// ---- Read what exists ----
const dashboards = await listAll('/dashboards/?limit=100');
let dashboard = dashboards.find((d) => d.name === spec.dashboard.name && !d.deleted) ?? null;
const existing = new Map(); // insight name -> { id, dashboards }
for (const i of await listAll('/insights/?limit=100&saved=true&basic=true')) {
  if (i.name && !i.deleted && !existing.has(i.name)) existing.set(i.name, { id: i.id, short_id: i.short_id, dashboards: dashboardIdsOf(i) });
}
const textBodies = new Set();
if (dashboard) {
  const full = await api('GET', `/dashboards/${dashboard.id}/`);
  for (const t of full.tiles ?? []) if (t.text?.body) textBodies.add(t.text.body);
}

if (dryRun) {
  printPlan(dashboard, existing, textBodies);
  process.exit(0);
}

// ---- Apply ----
if (!dashboard) {
  dashboard = await api('POST', '/dashboards/', { name: spec.dashboard.name, description: spec.dashboard.description ?? '', pinned: true });
  console.log(`Created dashboard ${dashboard.id}: ${spec.dashboard.name}`);
} else {
  await api('PATCH', `/dashboards/${dashboard.id}/`, { description: spec.dashboard.description ?? '' });
  console.log(`Updating dashboard ${dashboard.id}: ${spec.dashboard.name}`);
}

let created = 0;
let updated = 0;
for (const section of spec.sections) {
  const body = headerBody(section);
  if (!textBodies.has(body)) {
    await api('PATCH', `/dashboards/${dashboard.id}/`, { tiles: [{ text: { body }, layouts: {}, color: null }] });
    console.log(`  + header: ${section.title}`);
  }
  for (const insight of section.insights) {
    const payload = { name: insight.name, description: insight.description ?? '', query: insight.query, saved: true };
    const found = existing.get(insight.name);
    if (found) {
      const dashboardsOf = Array.from(new Set([...found.dashboards, dashboard.id]));
      await api('PATCH', `/insights/${found.id}/`, { ...payload, dashboards: dashboardsOf });
      updated += 1;
      console.log(`  ~ ${insight.name}`);
    } else {
      const made = await api('POST', '/insights/', { ...payload, dashboards: [dashboard.id] });
      existing.set(insight.name, { id: made.id, short_id: made.short_id, dashboards: [dashboard.id] });
      created += 1;
      console.log(`  + ${insight.name}`);
    }
  }
}
console.log(`\nDone: ${created} insights created, ${updated} updated. ${host}/project/${project}/dashboard/${dashboard.id}`);

function headerBody(section) {
  return `## ${section.title}${section.description ? `\n\n${section.description}` : ''}`;
}

function printPlan(dash, found, bodies) {
  console.log(dash ? `Dashboard exists (id ${dash.id}); its description would be updated.` : 'Dashboard would be created.');
  for (const section of spec.sections) {
    console.log(`\n${bodies.has(headerBody(section)) ? '=' : '+'} ${section.title}`);
    for (const insight of section.insights) {
      const f = found.get(insight.name);
      console.log(`  ${f ? `~ update #${f.id}` : '+ create'}  ${insight.name}  [${insight.query.kind}: ${insight.query.source?.kind ?? ''}]`);
    }
  }
  console.log('\n(+ create, ~ update in place, = already present)');
}
