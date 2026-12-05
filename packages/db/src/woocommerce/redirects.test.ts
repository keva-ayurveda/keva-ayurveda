import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRedirects, checkPathPattern, oldPath, redirectsToCsv, type RedirectSource } from './redirects';

const product = (over: Partial<RedirectSource> = {}): RedirectSource => ({
  kind: 'product',
  sourceId: 1,
  permalink: 'https://www.shop.example.com/product/neem-face-wash-2/',
  slug: 'neem-face-wash-2',
  handle: 'neem-face-wash',
  ...over,
});

test('product and nested category permalinks map to the new paths, host dropped', () => {
  const r = buildRedirects(
    [
      product(),
      { kind: 'collection', sourceId: 2, permalink: 'https://shop.example.com/product-category/personal-care/hair-care/', slug: 'hair-care', handle: 'hair-care' },
    ],
    { trailingSlash: 'keep' },
  );
  assert.deepEqual(
    r.map((x) => [x.from, x.to, x.status]),
    [
      ['/product/neem-face-wash-2/', '/products/neem-face-wash', 301],
      ['/product-category/personal-care/hair-care/', '/collections/hair-care', 301],
    ],
  );
});

test('trailing-slash modes', () => {
  assert.deepEqual(
    buildRedirects([product()], { trailingSlash: 'strip' }).map((x) => x.from),
    ['/product/neem-face-wash-2'],
  );
  assert.deepEqual(
    buildRedirects([product()]).map((x) => x.from),
    ['/product/neem-face-wash-2/', '/product/neem-face-wash-2'],
  );
});

test('custom patterns, fallback paths, plain permalinks, de-duplication and no self-redirects', () => {
  const r = buildRedirects(
    [
      product({ permalink: null, slug: 'caf%C3%A9' }),
      product({ sourceId: 3, permalink: 'https://shop.example.com/?product=plain-one', handle: 'plain-one' }),
      product({ sourceId: 4, permalink: 'https://shop.example.com/shop/same/', handle: 'same' }),
      product({ sourceId: 5, permalink: null, slug: 'caf%C3%A9', handle: 'other' }),
    ],
    { productPath: '/shop/{handle}', trailingSlash: 'keep' },
  );
  assert.deepEqual(
    r.map((x) => [x.from, x.to]),
    [
      ['/product/caf%C3%A9/', '/shop/neem-face-wash'],
      ['/?product=plain-one', '/shop/plain-one'],
    ],
  );
});

test('oldPath', () => {
  assert.equal(oldPath('https://a.example/product/x/#reviews', '/f/'), '/product/x/');
  assert.equal(oldPath('/product/y/', '/f/'), '/product/y/');
  assert.equal(oldPath('ftp://a.example/x', '/f/'), '/f/');
  assert.equal(oldPath(null, 'nope'), null);
});

test('CSV has a header and quotes cells that need it', () => {
  const csv = redirectsToCsv([
    { from: '/product/a,b/', to: '/products/a-b', status: 301, kind: 'product', sourceId: 1 },
    { from: '/product/"q"/', to: '/products/q', status: 301, kind: 'product', sourceId: 2 },
  ]);
  assert.equal(csv, 'from,to,status\n"/product/a,b/",/products/a-b,301\n"/product/""q""/",/products/q,301\n');
});

test('path patterns are validated', () => {
  assert.equal(checkPathPattern('/products/{handle}'), null);
  assert.match(checkPathPattern('products/{handle}')!, /start/);
  assert.match(checkPathPattern('//evil.example/{handle}')!, /start/);
  assert.match(checkPathPattern('/products/')!, /\{handle\}/);
  assert.match(checkPathPattern('/p/{handle} x')!, /spaces/);
});
