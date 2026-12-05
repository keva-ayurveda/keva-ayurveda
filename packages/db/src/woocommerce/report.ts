/**
 * Human-facing outputs of a plan: the redirect sources, a Markdown summary, console counts and a
 * stock template for the inventory CSV import. Pure string building.
 */
import type { CollectionPlan, ImportPlan, ProductPlan } from './plan';
import type { RedirectSource } from './redirects';

/** Products and collections that will exist after the import, for the redirect map. */
export function redirectSources(products: ProductPlan[], collections: CollectionPlan[]): RedirectSource[] {
  const live = (a: { action: string; reason?: string }) => a.action !== 'skip' || a.reason === 'unchanged';
  return [
    ...products.filter(live).map((p) => ({
      kind: 'product' as const,
      sourceId: p.sourceId,
      permalink: p.permalink,
      slug: p.sourceSlug,
      handle: p.handle,
    })),
    ...collections.filter(live).map((c) => ({
      kind: 'collection' as const,
      sourceId: c.sourceId,
      permalink: c.permalink,
      slug: c.handle,
      handle: c.handle,
    })),
  ];
}

/** Spreadsheet-safe CSV cell: quoted when needed, formula-leading characters neutralised. */
function cell(value: string | number | boolean | null): string {
  let s = value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * One row per imported variant with an empty quantity column, for the admin's inventory CSV
 * import (it matches rows by SKU). WooCommerce's in/out-of-stock flag is included as a hint.
 */
export function stockTemplateCsv(plan: ImportPlan): string {
  const rows: (string | number | boolean | null)[][] = [['sku', 'quantity', 'product', 'variant', 'woocommerce_in_stock']];
  for (const p of plan.products) {
    if (p.action === 'skip' && p.reason !== 'unchanged') continue;
    for (const v of p.variants) {
      if (!v.sku) continue;
      rows.push([v.sku, '', p.title, v.label === 'default' ? '' : v.label, v.isInStock ? 'yes' : 'no']);
    }
  }
  return `${rows.map((r) => r.map(cell).join(',')).join('\n')}\n`;
}

const md = (s: string) => s.replace(/[|\\`*_<>[\]]/g, (c) => `\\${c}`);

export function renderSummary(plan: ImportPlan): string {
  const t = plan.totals;
  const lines: string[] = [];
  lines.push('# WooCommerce import plan', '');
  lines.push(`- Source: ${plan.source.url ?? 'file'} (read ${plan.source.fetchedAt})`);
  lines.push(`- Compared with: ${plan.comparedWith === 'database' ? 'the store database' : 'an empty store (no database read)'}`);
  lines.push(`- New products are imported as: **${plan.status}**`);
  lines.push(`- Plan generated: ${plan.generatedAt}`, '');

  lines.push('| | Create | Update | Unchanged | Skipped |', '|---|---|---|---|---|');
  lines.push(`| Products | ${t.products.create} | ${t.products.update} | ${t.products.unchanged} | ${t.products.skipped + plan.notImported.length} |`);
  lines.push(`| Collections | ${t.collections.create} | ${t.collections.update} | ${t.collections.unchanged} | ${t.collections.skipped} |`);
  lines.push(`| Variants | ${t.variants.create} | ${t.variants.update} | | |`, '');
  lines.push(`- Images to add: ${t.images} (linked from their current URLs)`);
  lines.push(`- Variant SKUs generated (WooCommerce had none): ${t.variants.generatedSkus}`);
  lines.push(`- Variants out of stock on WooCommerce: ${t.variants.outOfStock}`);
  lines.push(`- Redirects: ${t.redirects}`, '');

  const notImported = [
    ...plan.notImported.map((s) => `- ${md(s.title)} (WooCommerce #${s.sourceId}): ${md(s.reason)}`),
    ...plan.products.filter((p) => p.action === 'skip' && p.reason !== 'unchanged').map((p) => `- ${md(p.title)} (WooCommerce #${p.sourceId}): ${md(p.reason ?? '')}`),
  ];
  if (notImported.length) lines.push('## Not imported', '', ...notImported, '');

  const changed = plan.products.filter((p) => p.action !== 'skip');
  if (changed.length) {
    lines.push('## Products', '', '| Action | Handle | Title | Variants | Changes |', '|---|---|---|---|---|');
    for (const p of changed) {
      const changes = p.action === 'create' ? 'new' : p.changes.slice(0, 6).join('; ') + (p.changes.length > 6 ? `; +${p.changes.length - 6} more` : '');
      lines.push(`| ${p.action} | ${md(p.handle)} | ${md(p.title)} | ${p.variants.length} | ${md(changes)} |`);
    }
    lines.push('');
  }

  const cols = plan.collections.filter((c) => c.action !== 'skip');
  if (cols.length) {
    lines.push('## Collections', '', '| Action | Handle | Category path | Products |', '|---|---|---|---|');
    for (const c of cols) lines.push(`| ${c.action} | ${md(c.handle)} | ${md(c.path.join(' › '))} | ${c.productCount} |`);
    lines.push('');
  }

  const warnings = [
    ...plan.warnings,
    ...plan.products.flatMap((p) => p.warnings.map((w) => `${p.handle}: ${w}`)),
  ];
  if (warnings.length) lines.push('## Warnings', '', ...warnings.map((w) => `- ${md(w)}`), '');

  lines.push(
    '## Not imported by design',
    '',
    '- Stock quantities (the Store API only says in or out of stock): fill `stock-template.csv` and use the admin inventory import.',
    '- Customers, orders, reviews, coupons, shipping and tax settings, and hidden or draft WooCommerce products.',
    '- Image files: products point at the WooCommerce image URLs. Move them to the store media bucket before the old site goes away.',
    '',
  );
  return lines.join('\n');
}

/** Short block for the terminal. */
export function consoleCounts(plan: ImportPlan): string {
  const t = plan.totals;
  return [
    `Products:    ${t.products.create} create, ${t.products.update} update, ${t.products.unchanged} unchanged, ${t.products.skipped + plan.notImported.length} not imported`,
    `Collections: ${t.collections.create} create, ${t.collections.update} update, ${t.collections.unchanged} unchanged`,
    `Variants:    ${t.variants.create} create, ${t.variants.update} update, ${t.variants.generatedSkus} generated SKUs, ${t.variants.outOfStock} out of stock on WooCommerce`,
    `Images:      ${t.images} to add`,
    `Redirects:   ${t.redirects}`,
  ].join('\n');
}
