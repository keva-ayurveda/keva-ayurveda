import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanSlugSuffix, mapCatalogue, slugify, toPaise, variantKey } from './map';
import type { WooProduct, WooSnapshot } from './types';

const fixture = (): WooSnapshot => JSON.parse(readFileSync(new URL('./fixtures/store-api.json', import.meta.url), 'utf8')) as WooSnapshot;

function snapshotWith(products: Partial<WooProduct>[], extra: Partial<WooSnapshot> = {}): WooSnapshot {
  return {
    source: { url: 'https://shop.example.com', fetchedAt: '2026-01-01T00:00:00.000Z', api: 'wc/store/v1' },
    products: products.map((p, i) => ({ id: 1000 + i, type: 'simple', prices: { price: '10000', regular_price: '10000', currency_code: 'INR', currency_minor_unit: 2 }, ...p })),
    variations: [],
    categories: [],
    ...extra,
  };
}

test('slugify folds case, accents, entities and percent-encoding', () => {
  assert.equal(slugify('Tulsi &amp; Ginger Tea – 50 g'), 'tulsi-and-ginger-tea-50-g');
  assert.equal(slugify('Crème Brûlée'), 'creme-brulee');
  assert.equal(slugify('caf%C3%A9-latte'), 'cafe-latte');
  assert.equal(slugify("Women's  Kurta!!"), 'womens-kurta');
  assert.equal(slugify('%e0%a4%a8%e0%a5%80%e0%a4%ae'), '');
});

test('WordPress duplicate suffixes are removed unless the title explains them', () => {
  assert.equal(cleanSlugSuffix('neem-face-wash-2', 'Neem Face Wash'), 'neem-face-wash');
  assert.equal(cleanSlugSuffix('detox-tea-copy', 'Detox Tea'), 'detox-tea');
  assert.equal(cleanSlugSuffix('detox-tea-copy-3', 'Detox Tea'), 'detox-tea');
  assert.equal(cleanSlugSuffix('soap-pack-of-2', 'Soap Pack of 2'), 'soap-pack-of-2');
  assert.equal(cleanSlugSuffix('vitamin-c-1000', 'Vitamin C 1000mg'), 'vitamin-c-1000');
  assert.equal(cleanSlugSuffix('herbal-oil-200ml-2', 'Herbal Oil 200ml'), 'herbal-oil-200ml');
  assert.equal(cleanSlugSuffix('iphone-case-1', 'Phone Case'), 'iphone-case-1');
});

test('toPaise scales from the currency minor unit', () => {
  assert.equal(toPaise('59900', 2), 59900);
  assert.equal(toPaise('599', 0), 59900);
  assert.equal(toPaise('599000', 3), 59900);
  assert.equal(toPaise('599005', 3), 59901);
  assert.equal(toPaise('59900', undefined), 59900);
  assert.equal(toPaise('', 2), null);
  assert.equal(toPaise('12.50', 2), null);
  assert.equal(toPaise('-100', 2), null);
  assert.equal(toPaise(undefined, 2), null);
});

test('fixture: products, handles, prices and what is not imported', () => {
  const c = mapCatalogue(fixture());
  assert.deepEqual(
    c.products.map((p) => p.handle),
    ['herbal-hair-oil-100-ml', 'neem-face-wash', 'soap-pack-of-2', 'detox-tea', 'daily-wellness-capsules', 'tulsi-ginger-tea-50-g'],
  );
  assert.deepEqual(
    c.skipped.map((s) => [s.sourceId, s.reason.split(':')[0]]),
    [
      [106, 'grouped product'],
      [107, 'external/affiliate product'],
      [108, 'no price'],
    ],
  );
  const oil = c.products[0]!;
  assert.equal(oil.title, 'Herbal Hair Oil 100 ml');
  assert.deepEqual(
    oil.variants.map((v) => [v.sku, v.priceAmount, v.compareAtAmount, v.option1]),
    [['HHO-100', 34900, 44900, null]],
  );
  assert.deepEqual(oil.tags, ['Hair', 'Oil']);
  assert.equal(oil.sourceStatus, 'active');
  assert.equal(oil.seoDescription, 'Light, non-sticky oil.');
  assert.ok(oil.description!.startsWith('<p>Light, non-sticky oil.</p>\n<p>Massage'));
  assert.ok(!/script|iframe|onclick|onerror|javascript:|style=/i.test(oil.description!), oil.description!);
  assert.deepEqual(
    oil.media.map((m) => [m.position, m.alt]),
    [
      [0, 'Hair oil bottle, front'],
      [1, 'Herbal Hair Oil 100 ml'],
    ],
  );
  assert.deepEqual(oil.metafields[1], { namespace: 'attributes', key: 'net_weight', value: { label: 'Net weight', values: ['100 ml'] } });
  assert.equal(c.products.find((p) => p.sourceId === 109)!.title, 'Tulsi & Ginger Tea – 50 g');
});

test('fixture: categories become flat collections; products join ancestors; uncategorized is dropped', () => {
  const c = mapCatalogue(fixture());
  const byHandle = new Map(c.collections.map((x) => [x.handle, x]));
  assert.ok(!byHandle.has('uncategorized'));
  assert.equal(byHandle.get('hair-care')!.parentHandle, 'personal-care');
  assert.deepEqual(byHandle.get('teas')!.path, ['Wellness', 'Teas']);
  assert.equal(byHandle.get('personal-care')!.description, '<p>Everyday care.</p>');
  assert.equal(byHandle.get('oils')!.title, 'Oils (Personal Care)');
  assert.equal(byHandle.get('oils-body-care')!.title, 'Oils (Body Care)');
  // A category missing from the category listing still becomes a collection.
  assert.equal(byHandle.get('seasonal')!.parentHandle, null);
  const p = (id: number) => c.products.find((x) => x.sourceId === id)!;
  assert.deepEqual(p(101).collections, ['hair-care', 'personal-care']);
  assert.deepEqual(p(109).collections, ['teas', 'seasonal', 'wellness']);
  assert.deepEqual(p(104).collections, []);
  assert.equal(byHandle.get('personal-care')!.productCount, 2);
  // Positions: parents before children.
  const positions = c.collections.map((x) => x.handle);
  assert.ok(positions.indexOf('personal-care') < positions.indexOf('hair-care'));
});

test('fixture: variable product → option axes, variants, "any" expansion, SKUs and variant images', () => {
  const c = mapCatalogue(fixture());
  const caps = c.products.find((p) => p.sourceId === 105)!;
  assert.deepEqual(caps.options, ['Pack size', 'Strength']);
  assert.deepEqual(
    caps.variants.map((v) => [v.option1, v.option2, v.sku, v.skuGenerated, v.priceAmount, v.compareAtAmount, v.isInStock]),
    [
      ['30 capsules', 'Regular', 'DWC-30', false, 49900, null, true],
      // 202 shows the parent's SKU (inherited): a SKU is generated from the parent's.
      ['60 capsules', 'Regular', 'DWC-60-CAPSULES-REGULAR', true, 89900, 99900, false],
      // 203 is "30 capsules, any Strength": 30/Regular already exists, so only 30/Extra is added.
      ['30 capsules', 'Extra', 'DWC-30-CAPSULES-EXTRA', true, 54900, 59900, true],
    ],
  );
  assert.equal(caps.variants[0]!.key, variantKey('30 capsules', 'Regular', null));
  assert.deepEqual(
    caps.media.map((m) => [m.url.split('/').pop(), m.variantKey]),
    [
      ['capsules.jpg', null],
      ['capsules-60.jpg', variantKey('60 capsules', 'Regular', null)],
    ],
  );
  assert.deepEqual(caps.metafields.find((m) => m.namespace === 'attributes')?.value, { label: 'Key ingredients', values: ['Herb A', 'Herb B'] });
  assert.equal(caps.description, '<h2>Daily support</h2><p>Take one capsule a day.</p>');
  assert.equal(caps.isInStock, true);
  // Generated SKU for a simple product without one; stock flag kept.
  const wash = c.products.find((p) => p.sourceId === 102)!;
  assert.deepEqual([wash.variants[0]!.sku, wash.variants[0]!.skuGenerated, wash.isInStock], ['NEEM-FACE-WASH', true, false]);
});

test('mapping is deterministic', () => {
  assert.deepEqual(mapCatalogue(fixture()), mapCatalogue(fixture()));
});

test('handle collisions after suffix clean-up fall back to the original slug', () => {
  const c = mapCatalogue(
    snapshotWith([
      { name: 'Rose Water', slug: 'rose-water-2' },
      { name: 'Rose Water', slug: 'rose-water' },
      { name: 'Rose Water', slug: 'rose-water-copy' },
    ]),
  );
  assert.deepEqual(
    c.products.map((p) => p.handle),
    ['rose-water-2', 'rose-water', 'rose-water-copy'],
  );
});

test('duplicate SKUs across products: the first keeps it, later ones get the WooCommerce id', () => {
  const c = mapCatalogue(
    snapshotWith([
      { name: 'A', slug: 'a', sku: 'X1' },
      { name: 'B', slug: 'b', sku: 'x1' },
      { name: 'X1', slug: 'x1' },
    ]),
  );
  assert.deepEqual(
    c.products.map((p) => p.variants[0]!.sku),
    ['X1', 'x1-1001', 'X1-1002'],
  );
  assert.ok(c.products[1]!.warnings.some((w) => w.includes('also used by another product')));
});

test('other currencies, too many axes, missing variations and unknown types', () => {
  const c = mapCatalogue(
    snapshotWith([
      { name: 'USD item', slug: 'usd', prices: { price: '1000', currency_code: 'USD', currency_minor_unit: 2 } },
      {
        name: 'Four axes',
        slug: 'four',
        type: 'variable',
        attributes: ['A', 'B', 'C', 'D'].map((n) => ({ name: n, has_variations: true, terms: [{ name: 'x', slug: 'x' }] })),
        variations: [{ id: 1 }],
      },
      {
        name: 'Missing variations',
        slug: 'missing',
        type: 'variable',
        attributes: [{ name: 'Size', has_variations: true, terms: [{ name: 'S', slug: 's' }] }],
        variations: [{ id: 999, attributes: [{ name: 'Size', value: 's' }] }],
      },
      { name: 'Bundle plugin type', slug: 'bundle', type: 'woosb' },
      { name: 'Free sample', slug: 'free', prices: { price: '0', regular_price: '0', currency_minor_unit: 2 } },
    ]),
  );
  assert.deepEqual(
    c.skipped.map((s) => s.title),
    ['USD item', 'Four axes', 'Missing variations'],
  );
  assert.match(c.skipped[0]!.reason, /USD/);
  assert.match(c.skipped[1]!.reason, /4 variation attributes/);
  assert.match(c.skipped[2]!.reason, /no purchasable variations/);
  assert.ok(c.products[0]!.warnings.some((w) => w.includes('"woosb"')));
  assert.ok(c.products[1]!.warnings.some((w) => w.includes('priced at 0')));
});

test('draft status from a snapshot that carries it; brand becomes vendor', () => {
  const c = mapCatalogue(
    snapshotWith([
      { name: 'Draft one', slug: 'd', status: 'draft' },
      { name: 'Branded', slug: 'b', brands: [{ name: 'Maker &amp; Co' }] },
    ]),
    { defaultVendor: 'House' },
  );
  assert.equal(c.products[0]!.sourceStatus, 'draft');
  assert.equal(c.products[0]!.vendor, 'House');
  assert.equal(c.products[1]!.vendor, 'Maker & Co');
});
