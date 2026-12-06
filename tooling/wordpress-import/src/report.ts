/** summary.md: what a reviewer reads before `--apply`. Pure. */
import { splitLost, wordDeltaPercent, type Plan } from './plan';

const kb = (bytes: number | null) => (bytes === null ? 'size unknown' : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const tagsOf = (rec: Record<string, number>) =>
  Object.entries(rec)
    .map(([tag, n]) => `\`<${tag}>\`${n > 1 ? ` ×${n}` : ''}`)
    .join(', ');
const list = (items: string[], empty = 'None.') => (items.length ? items.map((i) => `- ${i}`).join('\n') : empty);

export function consoleCounts(plan: Plan): string {
  const c = plan.counts;
  return [
    `Posts:      ${c.posts} (${c.create} to create, ${c.update} to update, ${c.unchanged} unchanged)`,
    `Categories: ${c.categories} (${c.categoriesSkipped} without posts skipped)`,
    `Tags:       ${c.tags} (${c.tagsSkipped} without posts skipped)`,
    `Images:     ${c.images} (${c.featuredImages} featured, ${c.bodyImages} in bodies, ${c.imageProblems} with a problem)`,
    `Redirects:  ${c.redirects} (${c.postRedirects} posts, ${c.renamedRedirects} renamed-post URLs)`,
  ].join('\n');
}

export function renderSummary(plan: Plan): string {
  const c = plan.counts;
  const out: string[] = [];
  const h = (title: string) => out.push('', `## ${title}`, '');

  out.push('# WordPress import: dry run', '');
  out.push(`Source: ${plan.source.url} (read ${plan.source.fetchedAt})`);
  out.push(`New posts are created as **${plan.options.status}**. Compared with: ${plan.options.comparedWith === 'database' ? 'the database' : 'nothing (every post counts as new)'}.`);
  out.push('', '| | Count |', '|---|---|');
  out.push(`| Posts | ${c.posts} (${c.create} create, ${c.update} update, ${c.unchanged} unchanged) |`);
  out.push(`| Categories | ${c.categories} imported, ${c.categoriesSkipped} without posts skipped |`);
  out.push(`| Tags | ${c.tags} imported, ${c.tagsSkipped} without posts skipped |`);
  out.push(`| Images | ${c.images} (${c.featuredImages} featured, ${c.bodyImages} in bodies) |`);
  out.push(`| Redirects | ${c.redirects} (${c.postRedirects} posts, ${c.renamedRedirects} renamed-post URLs${plan.redirects.kept ? `, ${plan.redirects.kept} other entries kept` : ''}) |`);

  h('Categories');
  out.push('| Name | Slug | Posts |', '|---|---|---|');
  for (const cat of plan.categories) out.push(`| ${cat.name} | \`${cat.slug}\` | ${cat.posts} |`);
  if (plan.skippedTerms.categories.length) out.push('', `Not imported (no posts): ${plan.skippedTerms.categories.map((s) => `\`${s}\``).join(', ')}`);

  h('Tags');
  const single = plan.tags.filter((t) => t.posts === 1).length;
  out.push(`${plan.tags.length} tags; ${single} are on one post only.`, '');
  out.push(plan.tags.map((t) => `${t.name} (${t.posts})`).join(' · '));
  if (plan.skippedTerms.tags.length) out.push('', `Not imported (no posts): ${plan.skippedTerms.tags.map((s) => `\`${s}\``).join(', ')}`);

  const noTags = plan.posts.filter((p) => p.tagSlugs.length === 0);
  h(`Posts with no tags (${noTags.length})`);
  out.push('These get no `keywords` in the Article schema, as on WordPress.', '', list(noTags.map((p) => `\`${p.slug}\``)));

  const onlyUncat = plan.posts.filter((p) => p.categorySlugs.length === 1 && p.categorySlugs[0] === 'uncategorized');
  h(`Posts only in Uncategorized (${onlyUncat.length})`);
  out.push('These get no `articleSection`, as on WordPress.', '', list(onlyUncat.map((p) => `\`${p.slug}\``)));

  const termMismatch: string[] = [];
  for (const n of plan.notes) {
    if (n.unmatchedSections.length) termMismatch.push(`\`${n.slug}\`: Yoast articleSection names not among the post's categories: ${n.unmatchedSections.join(', ')}`);
    if (n.unmatchedKeywords.length) termMismatch.push(`\`${n.slug}\`: Yoast keywords not among the post's tags: ${n.unmatchedKeywords.join(', ')}`);
  }
  h('Schema parity notes');
  out.push(list(termMismatch, 'Every Yoast articleSection and keyword matched one of the post\'s own terms.'));
  if (plan.schemaGaps.length) {
    out.push('', 'Posts that have real categories or tags, but whose WordPress page carries no `articleSection` / `keywords` today. The import links the terms (WordPress order); the storefront would add the field unless it is told not to:', '');
    out.push(list(plan.schemaGaps.map((g) => `\`${g.slug}\`: ${g.what}`)));
  }
  const noDescription = plan.posts.filter((p) => !p.seoDescription);
  out.push('', `${noDescription.length} of ${c.posts} posts have no Yoast meta description; \`seo_description\` stays empty for them (WordPress prints no meta description either).`);
  const noSeoTitle = plan.posts.filter((p) => !p.seoTitle);
  if (noSeoTitle.length) out.push('', `No Yoast title: ${noSeoTitle.map((p) => `\`${p.slug}\``).join(', ')}`);

  h('What sanitising changed');
  const removed: string[] = [];
  const lostImages: string[] = [];
  const unwrappedTotal: Record<string, number> = {};
  for (const n of plan.notes) {
    const s = splitLost(n.lostElements);
    if (Object.keys(s.removed).length) removed.push(`\`${n.slug}\`: ${tagsOf(s.removed)}`);
    if (s.images) lostImages.push(`\`${n.slug}\`: ${s.images} image${s.images > 1 ? 's' : ''} with no usable http(s) address`);
    for (const [tag, k] of Object.entries(s.unwrapped)) unwrappedTotal[tag] = (unwrappedTotal[tag] ?? 0) + k;
  }
  out.push('**Removed with their content** (script, iframe, form and similar):', '', list(removed), '');
  out.push('**Images dropped:**', '', list(lostImages), '');
  const h1Posts = plan.notes.filter((n) => n.h1Count > 0);
  out.push(`**\`<h1>\` inside the body, stored as \`<h2>\`:** ${h1Posts.length} posts, ${h1Posts.reduce((a, n) => a + n.h1Count, 0)} headings.`);
  if (h1Posts.length) out.push('', h1Posts.map((n) => `\`${n.slug}\``).join(', '));
  out.push('', `**Wrapper, empty or unlinked tags removed, text kept:** ${Object.keys(unwrappedTotal).length ? tagsOf(unwrappedTotal) : 'none'}. \`class\`, \`id\`, \`style\`, \`srcset\`, \`target\` and \`rel\` attributes are removed everywhere.`);
  const anchors = plan.notes.filter((n) => n.brokenAnchors.length);
  out.push('', `**In-page links whose target \`id\` was removed** (table-of-contents links that no longer jump): ${anchors.length} posts, ${anchors.reduce((a, n) => a + n.brokenAnchors.length, 0)} links.`);
  if (anchors.length) out.push('', list(anchors.map((n) => `\`${n.slug}\`: ${n.brokenAnchors.length}`)));

  const deltas = plan.notes
    .map((n) => ({ n, pct: wordDeltaPercent(n.wordsBefore, n.wordsAfter) }))
    .filter((d) => d.pct > 2)
    .sort((a, b) => b.pct - a.pct);
  out.push('', '**Word count changed by more than 2%:**', '', list(deltas.map((d) => `\`${d.n.slug}\`: ${d.n.wordsBefore} → ${d.n.wordsAfter} words (${d.pct.toFixed(1)}%)`)));

  h('Links');
  out.push(`${plan.notes.reduce((a, n) => a + n.rewrittenLinks, 0)} links to old post, list, category, tag or author URLs now point to \`/blog/<slug>\` or \`/blog\`.`);
  const unknown = plan.notes.filter((n) => n.unknownPostLinks.length);
  out.push('', '**Links to old post URLs that are not a current post** (left as they are):', '', list(unknown.map((n) => `\`${n.slug}\`: ${n.unknownPostLinks.join(', ')}`)));
  const odd = plan.notes.filter((n) => n.oddLinks.length);
  out.push('', '**Links that look like editing mistakes on WordPress** (imported unchanged; fix in admin later):', '');
  out.push(list(odd.map((n) => `\`${n.slug}\`: ${n.oddLinks.length} (${[...new Set(n.oddLinks.map((l) => l.replace(/[?#].*$/, '')))].join(', ')})`)));

  h(`Images (${c.images})`);
  const imgs = plan.images;
  if (plan.options.skipImages) out.push('`--skip-images`: nothing is uploaded and image URLs keep pointing at WordPress.', '');
  out.push(imgs.publicBase ? `Upload target: \`${imgs.publicBase}/…\`` : 'Upload target unknown (SUPABASE_URL is not set); object paths are listed below.');
  const noCover = plan.posts.filter((p) => !p.coverImage);
  out.push('', `Posts without a cover image: ${noCover.length ? noCover.map((p) => `\`${p.slug}\``).join(', ') : 'none'}.`);
  const viaOg = plan.posts.filter((p) => plan.coverFromOgImage.includes(p.sourceId));
  if (viaOg.length) out.push('', `Cover taken from Yoast's og:image because the REST API hides the featured image (no alt text available): ${viaOg.map((p) => `\`${p.slug}\``).join(', ')}.`);
  const problems = imgs.items.filter((i) => i.problem);
  out.push('', '**Problems:**', '', list(problems.map((i) => `${i.sourceUrl}: ${i.problem} (${i.posts.join(', ')})`)));
  const notes = imgs.items.filter((i) => i.note);
  out.push('', '**Heavy originals** (over 2 MB; converted to WebP on upload):', '', list(notes.map((i) => `${i.sourceUrl}: ${i.note}`)));
  out.push('', '**Body images hosted elsewhere** (left as they are):', '', list(imgs.external.map((e) => `${e.url} (\`${e.post}\`)`)));
  out.push('', '**To upload** (skipped when the object already exists):', '', '| Kind | Object path | Size | Post |', '|---|---|---|---|');
  for (const i of imgs.items) out.push(`| ${i.kind} | \`${i.objectPath}\` | ${kb(i.bytes)} | ${i.posts.map((s) => `\`${s}\``).join(', ')} |`);

  h(`Redirects (${c.redirects})`);
  out.push(`Written to \`${plan.redirects.file}\`. \`from\` is the decoded path with no trailing slash.`, '');
  out.push(`- ${c.postRedirects} current posts: \`/YYYY/MM/DD/<slug>\` → \`/blog/<slug>\``);
  out.push(`- ${c.renamedRedirects} renamed-post URLs that WordPress sends to a current post today: ${c.renamedRedirects - c.renamedByCanonical} by a 301, ${c.renamedByCanonical} by serving the post itself with a canonical link (WordPress answers 200 on those)`);
  if (plan.redirects.kept) out.push(`- ${plan.redirects.kept} entries that are not WordPress post URLs, kept from the existing file`);
  if (plan.redirects.renamed.length) {
    out.push('', '**Renamed-post redirects:**', '', '| From | To |', '|---|---|');
    for (const r of plan.redirects.renamed) out.push(`| \`${r.from}\` | \`${r.to}\` |`);
  }
  if (plan.oldUrls) {
    const r = plan.oldUrls.results;
    const current = new Set(plan.posts.map((p) => p.legacyPath));
    const isCurrent = r.filter((x) => current.has(x.path));
    const redirected = new Set(plan.redirects.renamed.map((x) => x.from));
    const rest = r.filter((x) => !current.has(x.path) && !redirected.has(x.path));
    out.push('', `**Old URLs checked:** ${plan.oldUrls.checked}. ${isCurrent.length} are current posts, ${redirected.size} redirect to a current post, ${rest.length} do neither (no redirect is written for them):`, '');
    out.push(list(rest.map((x) => `\`${x.path}\`: HTTP ${x.status || 'error'}${x.targetPath ? ` → \`${x.targetPath}\` (not a post)` : ''}`)));
    if (plan.oldUrls.rejectedLines.length) out.push('', `Lines ignored (not a URL on this site): ${plan.oldUrls.rejectedLines.length}`);
  } else {
    out.push('', 'No old-URL check in this run (`--old-urls` not given and none saved in the snapshot).');
  }

  return `${out.join('\n')}\n`;
}
