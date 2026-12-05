import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { executeCollectionOps, executeProductOps, type RowWriter } from './apply';
import { mapCatalogue } from './map';
import { buildPlan, planCollection, planProduct, stableStringify, type PlanOptions, type RowOp } from './plan';
import { buildRedirects } from './redirects';
import { redirectSources, renderSummary, stockTemplateCsv } from './report';
import { EMPTY_STATE, type ExistingState, type MappedCatalogue, type WooSnapshot } from './types';

const fixture = (): WooSnapshot => JSON.parse(readFileSync(new URL('./fixtures/store-api.json', import.meta.url), 'utf8')) as WooSnapshot;

/**
 * In-memory stand-in for the tables the importer writes, with the same constraints that matter:
 * unique product and collection handles, unique (product, option1..3) when no option is null
 * (Postgres treats NULLs as distinct), and the collection_products primary key.
 */
function memoryStore() {
  let seq = 0;
  const id = (p: string) => `${p}-${++seq}`;
  const products: { id: string; handle: string; title: string; description: string | null; seoDescription: string | null; vendor: string | null; tags: string[]; status: 'draft' | 'active' | 'archived'; publishedAt: boolean }[] = [];
  const collections: { id: string; handle: string; title: string; description: string | null; imagePath: string | null; publishedAt: boolean; position: number }[] = [];
  const options: { productId: string; name: string; position: number }[] = [];
  const variants: { id: string; productId: string; sku: string | null; priceAmount: number; compareAtAmount: number | null; option1: string | null; option2: string | null; option3: string | null; position: number }[] = [];
  const stock: { variantId: string }[] = [];
  const media: { productId: string; variantId: string | null; url: string; alt: string | null; position: number }[] = [];
  const metafields = new Map<string, unknown>();
  const links: { collectionId: string; productId: string; position: number }[] = [];
  const audits: { action: string; entityId: string | null }[] = [];

  const writer: RowWriter = {
    async insertCollection(handle, values, publish) {
      if (collections.some((c) => c.handle === handle)) throw new Error(`duplicate collection handle ${handle}`);
      const row = { id: id('col'), handle, ...values, publishedAt: publish };
      collections.push(row);
      return row.id;
    },
    async updateCollection(cid, set, publish) {
      const c = collections.find((x) => x.id === cid)!;
      Object.assign(c, set);
      if (publish) c.publishedAt = true;
    },
    async collectionIdByHandle(handle) {
      return collections.find((c) => c.handle === handle)?.id ?? null;
    },
    async insertProduct(values, publish) {
      if (products.some((p) => p.handle === values.handle)) throw new Error(`duplicate handle ${values.handle}`);
      const row = { id: id('prod'), ...values, publishedAt: publish };
      products.push(row);
      return row.id;
    },
    async updateProduct(pid, set, publish) {
      const p = products.find((x) => x.id === pid)!;
      Object.assign(p, set);
      if (publish) p.publishedAt = true;
    },
    async insertOption(productId, name, position) {
      options.push({ productId, name, position });
    },
    async insertVariant(productId, values) {
      const clash = variants.some(
        (v) => v.productId === productId && values.option1 !== null && values.option2 !== null && values.option3 !== null && v.option1 === values.option1 && v.option2 === values.option2 && v.option3 === values.option3,
      );
      if (clash) throw new Error('unique (product_id, option1, option2, option3)');
      const row = { id: id('var'), productId, ...values };
      variants.push(row);
      return row.id;
    },
    async updateVariant(vid, set) {
      Object.assign(variants.find((v) => v.id === vid)!, set);
    },
    async ensureStockRow(variantId) {
      if (!stock.some((s) => s.variantId === variantId)) stock.push({ variantId });
    },
    async insertMedia(productId, variantId, url, alt, position) {
      media.push({ productId, variantId, url, alt, position });
    },
    async upsertMetafield(productId, namespace, key, value) {
      // Simulate the jsonb round trip, which reorders object keys.
      metafields.set(`${productId}|${namespace}/${key}`, JSON.parse(stableStringify(value)));
    },
    async linkCollection(collectionId, productId, position) {
      if (!links.some((l) => l.collectionId === collectionId && l.productId === productId)) links.push({ collectionId, productId, position });
    },
    async audit(action, _entity, entityId) {
      audits.push({ action, entityId });
    },
  };

  const state = (): ExistingState => ({
    products: products.map((p) => ({
      id: p.id,
      handle: p.handle,
      title: p.title,
      description: p.description,
      seoDescription: p.seoDescription,
      vendor: p.vendor,
      status: p.status,
      tags: [...p.tags],
      hasPublishedAt: p.publishedAt,
      options: options.filter((o) => o.productId === p.id).sort((a, b) => a.position - b.position).map((o) => o.name),
      variants: variants.filter((v) => v.productId === p.id).sort((a, b) => a.position - b.position).map(({ productId: _p, position: _pos, ...v }) => v),
      mediaUrls: media.filter((m) => m.productId === p.id).sort((a, b) => a.position - b.position).map((m) => m.url),
      collectionHandles: links.filter((l) => l.productId === p.id).map((l) => collections.find((c) => c.id === l.collectionId)!.handle),
      metafields: Object.fromEntries([...metafields].filter(([k]) => k.startsWith(`${p.id}|`)).map(([k, v]) => [k.split('|')[1]!, v])),
    })),
    collections: collections.map((c) => ({ id: c.id, handle: c.handle, title: c.title, description: c.description, imagePath: c.imagePath, hasPublishedAt: c.publishedAt })),
  });

  return { writer, state, products, collections, variants, media, stock, links, options, audits };
}

/** Same sequence as applyCatalogue: collections, then each product re-planned against current rows. */
async function applyAll(catalogue: MappedCatalogue, store: ReturnType<typeof memoryStore>, opts: PlanOptions) {
  const s = store.state();
  for (const c of catalogue.collections) await executeCollectionOps(planCollection(c, s, opts).ops, store.writer);
  const actions: string[] = [];
  for (const p of catalogue.products) {
    const plan = planProduct(p, store.state(), opts);
    if (plan.action !== 'skip') await executeProductOps(plan, store.writer);
    actions.push(plan.action === 'skip' ? `skip:${plan.reason}` : plan.action);
  }
  return actions;
}

const opsOf = (ops: RowOp[], kind: RowOp['op']) => ops.filter((o) => o.op === kind);

test('first plan against an empty store creates every row in order', () => {
  const catalogue = mapCatalogue(fixture());
  const plan = buildPlan({
    catalogue,
    existing: EMPTY_STATE,
    comparedWith: 'none',
    source: { url: 'https://shop.example.com', fetchedAt: 'x' },
    options: { status: 'draft' },
    redirects: (p, c) => buildRedirects(redirectSources(p, c), { trailingSlash: 'keep' }),
    generatedAt: '2026-01-01T00:00:00.000Z',
  });
  assert.deepEqual(plan.totals.products, { create: 6, update: 0, unchanged: 0, skipped: 0 });
  assert.deepEqual(plan.totals.collections, { create: 10, update: 0, unchanged: 0, skipped: 0 });
  assert.equal(plan.totals.variants.create, 8);
  assert.equal(plan.totals.images, 8);
  assert.equal(plan.totals.redirects, 16);
  assert.equal(plan.notImported.length, 3);
  assert.ok(plan.warnings.some((w) => w.includes('empty store')));

  const caps = plan.products.find((p) => p.sourceId === 105)!;
  assert.deepEqual(
    caps.ops.map((o) => o.op),
    [
      'insert_product',
      'insert_option',
      'insert_option',
      'insert_variant',
      'insert_variant',
      'insert_variant',
      'ensure_stock_row',
      'ensure_stock_row',
      'ensure_stock_row',
      'insert_media',
      'insert_media',
      'upsert_metafield',
      'upsert_metafield',
      'link_collection',
    ],
  );
  const insert = caps.ops[0] as Extract<RowOp, { op: 'insert_product' }>;
  assert.deepEqual([insert.values.status, insert.publish, insert.values.handle], ['draft', false, 'daily-wellness-capsules']);
  // Stock is never invented: no op carries a quantity.
  assert.ok(!JSON.stringify(plan.products.map((p) => p.ops)).match(/"(available|onHand|quantity)"/));
  assert.ok(plan.collections.every((c) => (c.ops[0] as Extract<RowOp, { op: 'insert_collection' }>).publish === false));
});

test('--status active publishes products and collections; a WooCommerce draft stays draft', () => {
  const snap = fixture();
  snap.products[0]!.status = 'draft';
  const catalogue = mapCatalogue(snap);
  const first = planProduct(catalogue.products[0]!, EMPTY_STATE, { status: 'active' });
  const second = planProduct(catalogue.products[1]!, EMPTY_STATE, { status: 'active' });
  assert.equal(first.status, 'draft');
  assert.equal(second.status, 'active');
  assert.equal((second.ops[0] as Extract<RowOp, { op: 'insert_product' }>).publish, true);
  assert.equal((planCollection(catalogue.collections[0]!, EMPTY_STATE, { status: 'active' }).ops[0] as Extract<RowOp, { op: 'insert_collection' }>).publish, true);
});

test('apply writes the plan, and a re-run is a no-op (idempotent)', async () => {
  const catalogue = mapCatalogue(fixture());
  const store = memoryStore();
  const first = await applyAll(catalogue, store, { status: 'draft' });
  assert.deepEqual(first, ['create', 'create', 'create', 'create', 'create', 'create']);
  assert.equal(store.products.length, 6);
  assert.equal(store.variants.length, 8);
  assert.equal(store.stock.length, 8);
  assert.equal(store.media.length, 8);
  assert.equal(store.collections.length, 10);
  assert.ok(store.products.every((p) => p.status === 'draft' && !p.publishedAt));
  // The variation image is linked to its variant.
  const v60 = store.variants.find((v) => v.option1 === '60 capsules')!;
  assert.equal(store.media.find((m) => m.url.endsWith('capsules-60.jpg'))!.variantId, v60.id);
  // One audit row per written product and per collection.
  assert.equal(store.audits.filter((a) => a.action === 'product.import').length, 6);
  assert.equal(store.audits.filter((a) => a.action === 'collection.import').length, 10);

  const again = buildPlan({
    catalogue,
    existing: store.state(),
    comparedWith: 'database',
    source: { url: null, fetchedAt: 'x' },
    options: { status: 'draft' },
  });
  assert.deepEqual(again.totals.products, { create: 0, update: 0, unchanged: 6, skipped: 0 });
  assert.deepEqual(again.totals.collections, { create: 0, update: 0, unchanged: 10, skipped: 0 });
  assert.equal(again.products.flatMap((p) => p.ops).length + again.collections.flatMap((c) => c.ops).length, 0);
  assert.ok(!again.warnings.some((w) => w.includes('empty store')));

  const rerun = await applyAll(catalogue, store, { status: 'draft' });
  assert.ok(rerun.every((a) => a === 'skip:unchanged'));
  assert.equal(store.variants.length, 8);
  assert.equal(store.media.length, 8);
});

test('a later run updates prices and text, adds new variants and images, and never deletes', async () => {
  const store = memoryStore();
  await applyAll(mapCatalogue(fixture()), store, { status: 'draft' });
  // Staff edit in the admin: an extra tag, an extra image and an extra variant on the soap.
  const soap = store.products.find((p) => p.handle === 'soap-pack-of-2')!;
  soap.tags.push('Staff pick');
  await store.writer.insertMedia(soap.id, null, 'https://media.example/own.jpg', null, 5);
  await store.writer.insertVariant(soap.id, { sku: 'SOAP-3', priceAmount: 39900, compareAtAmount: null, option1: 'Three', option2: null, option3: null, position: 1 });

  const snap = fixture();
  const s = snap.products.find((p) => p.id === 103)!;
  s.name = 'Soap Pack of 2 (New)';
  s.prices = { ...s.prices!, price: '27900', regular_price: '29900' };
  s.tags = [{ id: 1, name: 'Gift', slug: 'gift' }];
  s.images = [...(s.images ?? []), { id: 9, src: 'https://shop.example.com/wp-content/uploads/2026/01/soap-2.jpg', alt: '' }];
  const caps = snap.products.find((p) => p.id === 105)!;
  caps.variations = [...(caps.variations ?? []), { id: 204, attributes: [{ name: 'Pack size', value: '60-capsules' }, { name: 'Strength', value: 'Extra' }] }];
  snap.variations.push({ ...snap.variations[0]!, id: 204, sku: 'DWC-60X', prices: { price: '99900', regular_price: '99900', currency_code: 'INR', currency_minor_unit: 2 } });

  const catalogue = mapCatalogue(snap);
  const soapPlan = planProduct(catalogue.products.find((p) => p.sourceId === 103)!, store.state(), { status: 'draft' });
  assert.equal(soapPlan.action, 'update');
  assert.equal(soapPlan.matchedBy, 'handle');
  assert.deepEqual(soapPlan.changes, ['title', 'tags +1', 'default: price 299.00 → 279.00', 'default: compare-at none → 299.00', 'images +1']);
  const upd = opsOf(soapPlan.ops, 'update_product')[0] as Extract<RowOp, { op: 'update_product' }>;
  assert.deepEqual(upd.set, { title: 'Soap Pack of 2 (New)', tags: ['Staff pick', 'Gift'] });
  assert.equal(opsOf(soapPlan.ops, 'insert_media').length, 1);
  assert.equal((opsOf(soapPlan.ops, 'insert_media')[0] as Extract<RowOp, { op: 'insert_media' }>).position, 2);

  await applyAll(catalogue, store, { status: 'draft' });
  const soapAfter = store.products.find((p) => p.id === soap.id)!;
  assert.equal(soapAfter.title, 'Soap Pack of 2 (New)');
  assert.ok(soapAfter.tags.includes('Staff pick') && soapAfter.tags.includes('Gift'));
  assert.ok(store.media.some((m) => m.url === 'https://media.example/own.jpg'));
  assert.ok(store.variants.some((v) => v.sku === 'SOAP-3'), 'staff variant kept');
  assert.equal(store.variants.find((v) => v.sku === 'SOAP-2')!.priceAmount, 27900);
  const added = store.variants.find((v) => v.sku === 'DWC-60X')!;
  assert.deepEqual([added.option1, added.option2, added.position], ['60 capsules', 'Extra', 3]);
  assert.ok(store.stock.some((r) => r.variantId === added.id));
  assert.equal(store.products.length, 6);
});

test('status only moves forward: draft → active on an active run, archived is left alone', async () => {
  const store = memoryStore();
  const catalogue = mapCatalogue(fixture());
  await applyAll(catalogue, store, { status: 'draft' });
  store.products.find((p) => p.handle === 'detox-tea')!.status = 'archived';

  const plan = buildPlan({ catalogue, existing: store.state(), comparedWith: 'database', source: { url: null, fetchedAt: 'x' }, options: { status: 'active' } });
  const byHandle = new Map(plan.products.map((p) => [p.handle, p]));
  const oil = byHandle.get('herbal-hair-oil-100-ml')!;
  assert.deepEqual(oil.changes, ['status draft → active']);
  assert.equal((oil.ops[0] as Extract<RowOp, { op: 'update_product' }>).publish, true);
  assert.equal(byHandle.get('detox-tea')!.reason, 'unchanged');
  assert.equal(plan.totals.collections.update, 10, 'collections get published');

  await applyAll(catalogue, store, { status: 'active' });
  // A draft run afterwards never demotes.
  const back = buildPlan({ catalogue, existing: store.state(), comparedWith: 'database', source: { url: null, fetchedAt: 'x' }, options: { status: 'draft' } });
  assert.equal(back.totals.products.unchanged, 6);
  assert.equal(store.products.find((p) => p.handle === 'detox-tea')!.status, 'archived');
});

test('matching by SKU keeps the existing handle; SKU conflicts are skipped, not overwritten', async () => {
  const catalogue = mapCatalogue(fixture());
  const oil = catalogue.products[0]!;

  const store = memoryStore();
  const pid = await store.writer.insertProduct({ title: 'Old', handle: 'hair-oil', description: null, seoDescription: null, vendor: null, tags: [], status: 'active' }, true);
  await store.writer.insertVariant(pid, { sku: 'hho-100', priceAmount: 30000, compareAtAmount: null, option1: null, option2: null, option3: null, position: 0 });
  const bySku = planProduct(oil, store.state(), { status: 'draft' });
  assert.deepEqual([bySku.action, bySku.matchedBy, bySku.handle, bySku.existingId], ['update', 'sku', 'hair-oil', pid]);
  assert.ok(bySku.warnings.some((w) => w.includes('handle is kept')));
  const redirects = buildRedirects(redirectSources([bySku], []), { trailingSlash: 'keep' });
  assert.equal(redirects[0]!.to, '/products/hair-oil');

  // Handle matches one product while the SKU belongs to another.
  await store.writer.insertProduct({ title: 'Other', handle: oil.handle, description: null, seoDescription: null, vendor: null, tags: [], status: 'draft' }, false);
  const conflict = planProduct(oil, store.state(), { status: 'draft' });
  assert.equal(conflict.action, 'skip');
  assert.match(conflict.reason!, /SKU already used by another product: hho-100 \(on hair-oil\)/);
  assert.equal(conflict.ops.length, 0);
});

test('existing collections keep their title; only empty fields are filled', () => {
  const c = mapCatalogue(fixture()).collections.find((x) => x.handle === 'personal-care')!;
  const state: ExistingState = {
    products: [],
    collections: [{ id: 'c1', handle: 'personal-care', title: 'Renamed by staff', description: null, imagePath: 'https://media.example/own.jpg', hasPublishedAt: true }],
  };
  const plan = planCollection(c, state, { status: 'draft' });
  assert.equal(plan.action, 'update');
  assert.deepEqual(plan.ops, [{ op: 'update_collection', id: 'c1', handle: 'personal-care', set: { description: '<p>Everyday care.</p>' }, publish: false }]);
});

test('report outputs: summary and stock template', () => {
  const catalogue = mapCatalogue(fixture());
  const plan = buildPlan({ catalogue, existing: EMPTY_STATE, comparedWith: 'none', source: { url: 'https://shop.example.com', fetchedAt: 'x' }, options: { status: 'draft' } });
  const csv = stockTemplateCsv(plan).trim().split('\n');
  assert.equal(csv[0], 'sku,quantity,product,variant,woocommerce_in_stock');
  assert.equal(csv.length, 9);
  assert.ok(csv.includes('NEEM-FACE-WASH,,Neem Face Wash,,no'));
  assert.ok(csv.includes('DWC-60-CAPSULES-REGULAR,,Daily Wellness Capsules,60 capsules / Regular,no'));
  const summary = renderSummary(plan);
  assert.match(summary, /\| Products \| 6 \| 0 \| 0 \| 3 \|/);
  assert.match(summary, /Gift Set Bundle \(WooCommerce #106\): grouped product/);
  assert.match(summary, /Stock quantities/);
});
