import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRedirects, extractCatalog, extractChallenge, recommendationRule } from './extract.js';

const [bundlePath, sitemapPath] = process.argv.slice(2);
if (!bundlePath || !sitemapPath) {
  console.error('Usage: pnpm --filter yoga-import extract <bundle.js> <sitemap.xml>');
  process.exit(1);
}

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../data');
mkdirSync(dataDir, { recursive: true });
const write = (name: string, value: unknown) =>
  writeFileSync(resolve(dataDir, name), `${JSON.stringify(value, null, 2)}\n`);

const bundle = readFileSync(bundlePath, 'utf8'); // read as text only; never executed
const catalog = extractCatalog(bundle);
const challenge = extractChallenge(bundle);
const redirects = buildRedirects(readFileSync(sitemapPath, 'utf8'));

write('catalog.json', catalog);
write('challenge.json', challenge);
write('redirects.json', redirects);

console.log(
  `${catalog.categories.length} categories, ${catalog.courses.length} courses ` +
    `(${catalog.courses.filter((c) => c.status === 'live').length} live), ` +
    `${challenge.levels.length} levels, ${challenge.quiz.length} questions, ${challenge.talks.length} talks, ` +
    `${challenge.poses.length} poses, ${redirects.length} redirects; ` +
    `recommend rule ${recommendationRule(bundle).recovered ? 'recovered from bundle' : 'FALLBACK'}`,
);
