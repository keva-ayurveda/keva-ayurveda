/// <reference types="node" />
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildShopData, cardBadge, cardVariants, filterCollections, productsIn } from './shop-data';

const card = (handle: string, id: string) => ({ id, handle, title: handle, priceAmount: 24000, compareAtAmount: 30000, imagePath: null, onSale: handle === 'oil' });

const input = {
  cards: [card('churna', 'p1'), card('oil', 'p2'), card('tablet', 'p3')],
  meta: [
    { handle: 'churna', rx_required: false, tags: [], published_at: '2026-11-01' },
    { handle: 'oil', rx_required: true, tags: ['demo'], published_at: '2026-12-01' },
    { handle: 'tablet', rx_required: false, tags: [], published_at: '2026-10-01' },
  ],
  collections: [
    { handle: 'featured', title: 'Featured', collection_products: [{ position: 1, products: { handle: 'tablet', status: 'active' } }] },
    { handle: 'oils', title: 'Oils', collection_products: [{ position: 1, products: { handle: 'oil', status: 'active' } }] },
    { handle: 'empty', title: 'Empty', collection_products: [] },
    { handle: 'sale', title: 'Sale', collection_products: [{ position: 1, products: { handle: 'oil', status: 'active' } }] },
  ],
  variants: [
    { id: 'v1', product_id: 'p1', option1: '100 g', price_amount: 24000 },
    { id: 'v2', product_id: 'p2', option1: '200 ml', price_amount: 38500 },
    { id: 'v3', product_id: 'p2', option1: '450 ml', price_amount: 72000 },
    { id: 'v4', product_id: 'p3', option1: null, price_amount: 21000 },
  ],
  stock: { v1: true, v2: false, v3: true, v4: false },
};

test('featured products come first, then newest', () => {
  const data = buildShopData(input);
  assert.deepEqual(
    data.products.map((p) => p.handle),
    ['tablet', 'oil', 'churna'],
  );
});

test('cards carry the Rx flag, variants and stock', () => {
  const oil = buildShopData(input).products.find((p) => p.handle === 'oil')!;
  assert.equal(oil.rxRequired, true);
  assert.deepEqual(oil.variants.map((v) => [v.label, v.inStock]), [['200 ml', false], ['450 ml', true]]);
  assert.equal(oil.inStock, true);
});

test('a product with every variant out of stock is sold out and badged so', () => {
  const tablet = buildShopData(input).products.find((p) => p.handle === 'tablet')!;
  assert.equal(tablet.inStock, false);
  assert.deepEqual(cardBadge(tablet), { label: 'Sold out', tone: 'neutral' });
});

test('Rx beats Sale on the badge', () => {
  const oil = buildShopData(input).products.find((p) => p.handle === 'oil')!;
  assert.deepEqual(cardBadge(oil), { label: 'Rx', tone: 'rx' });
});

test('blank options read "Standard"; twins get the price appended', () => {
  const v = cardVariants(
    [
      { id: 'a', option1: '', price_amount: 10000 },
      { id: 'b', option1: null, price_amount: 20000 },
    ],
    null,
  );
  assert.deepEqual(v.map((x) => x.label), ['Standard · ₹100', 'Standard · ₹200']);
  assert.ok(v.every((x) => x.inStock), 'unknown stock counts as available');
});

test('filter chips skip empty and featured collections, categories first', () => {
  assert.deepEqual(filterCollections(buildShopData(input)).map((c) => c.handle), ['oils', 'sale']);
});

test('productsIn returns a collection in its order, or everything for null', () => {
  const data = buildShopData(input);
  assert.deepEqual(productsIn(data, 'oils').map((p) => p.handle), ['oil']);
  assert.equal(productsIn(data, null).length, 3);
  assert.deepEqual(productsIn(data, 'missing'), []);
});
