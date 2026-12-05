import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWooClient, DEFAULT_USER_AGENT, parseSnapshot, retryAfterMs, WooHttpError } from './client';

type Handler = (url: URL, init: RequestInit) => Response | Promise<Response>;

function json(body: unknown, headers: Record<string, string> = {}, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=UTF-8', ...headers } });
}

function harness(handler: Handler) {
  const calls: { url: URL; init: RequestInit }[] = [];
  const sleeps: number[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    calls.push({ url, init: init ?? {} });
    return handler(url, init ?? {});
  }) as typeof fetch;
  const client = createWooClient({
    baseUrl: 'https://shop.example.com/',
    fetch: fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    delayMs: 5,
  });
  return { client, calls, sleeps };
}

test('pages through products using X-WP-TotalPages, politely, with a neutral User-Agent', async () => {
  const { client, calls, sleeps } = harness((url) => {
    const page = Number(url.searchParams.get('page'));
    return json([{ id: page * 10 }, { id: page * 10 + 1 }], { 'X-WP-TotalPages': '3', 'X-WP-Total': '6' });
  });
  const products = await client.fetchProducts();
  assert.deepEqual(
    products.map((p) => p.id),
    [10, 11, 20, 21, 30, 31],
  );
  assert.equal(calls.length, 3);
  assert.equal(calls[0]!.url.pathname, '/wp-json/wc/store/v1/products');
  assert.equal(calls[0]!.url.searchParams.get('per_page'), '100');
  assert.equal(calls[0]!.url.searchParams.get('orderby'), 'menu_order');
  const headers = calls[0]!.init.headers as Record<string, string>;
  assert.equal(headers['User-Agent'], DEFAULT_USER_AGENT);
  assert.ok(!/example|shop/i.test(DEFAULT_USER_AGENT));
  assert.ok(calls[0]!.init.signal, 'requests carry a timeout signal');
  assert.deepEqual(sleeps, [5, 5]);
});

test('stops on an empty first page (TotalPages 0) and on a short page without the header', async () => {
  const empty = harness(() => json([], { 'X-WP-TotalPages': '0' }));
  assert.deepEqual(await empty.client.fetchCategories(), []);
  assert.equal(empty.calls.length, 1);

  const noHeader = harness((url) => json(url.searchParams.get('page') === '1' ? Array.from({ length: 100 }, (_, i) => ({ id: i + 1 })) : [{ id: 500 }]));
  assert.equal((await noHeader.client.fetchCategories()).length, 101);
  assert.equal(noHeader.calls.length, 2);
});

test('retries 429 and 5xx with Retry-After and backoff, then succeeds', async () => {
  let n = 0;
  const { client, sleeps } = harness(() => {
    n++;
    if (n === 1) return new Response('busy', { status: 429, headers: { 'retry-after': '2' } });
    if (n === 2) return new Response('oops', { status: 503 });
    return json([{ id: 1 }], { 'X-WP-TotalPages': '1' });
  });
  const cats = await client.fetchCategories();
  assert.equal(cats.length, 1);
  assert.deepEqual(sleeps, [2000, 5, 2000, 5]);
});

test('gives up after the retry budget and on non-retryable errors', async () => {
  const down = harness(() => new Response('down', { status: 502 }));
  await assert.rejects(down.client.fetchCategories(), (e: unknown) => e instanceof WooHttpError && e.status === 502);
  assert.equal(down.calls.length, 5);

  const forbidden = harness(() => new Response('no', { status: 403 }));
  await assert.rejects(forbidden.client.fetchCategories(), /HTTP 403/);
  assert.equal(forbidden.calls.length, 1);
});

test('network errors and timeouts are retried', async () => {
  let n = 0;
  const { client } = harness(() => {
    if (++n < 3) throw new TypeError('fetch failed');
    return json([{ id: 7 }], { 'X-WP-TotalPages': '1' });
  });
  assert.deepEqual(
    (await client.fetchCategories()).map((c) => c.id),
    [7],
  );
});

test('falls back to ?rest_route= when /wp-json/ is missing', async () => {
  const { client, calls } = harness((url) =>
    url.pathname.startsWith('/wp-json/') ? new Response('nf', { status: 404 }) : json([{ id: 1 }], { 'X-WP-TotalPages': '1' }),
  );
  await client.fetchCategories();
  assert.equal(calls[1]!.url.searchParams.get('rest_route'), '/wc/store/v1/products/categories');
});

test('rejects HTML responses, non-list bodies, and drops malformed records', async () => {
  const html = harness(() => new Response('<html>login</html>', { status: 200, headers: { 'content-type': 'text/html' } }));
  await assert.rejects(html.client.fetchCategories(), /Expected JSON/);

  const obj = harness(() => json({ code: 'x' }));
  await assert.rejects(obj.client.fetchCategories(), /Expected a list/);

  const mixed = harness(() => json([{ id: 1 }, { id: '2' }, null, [3], { id: 1 }], { 'X-WP-TotalPages': '1' }));
  assert.deepEqual(
    (await mixed.client.fetchCategories()).map((c) => c.id),
    [1],
  );
});

test('variations: paged listing, then single reads for any it missed; none fetched without variable products', async () => {
  const { client, calls } = harness((url) => {
    if (url.pathname.endsWith('/products/303')) return json({ id: 303, type: 'variation', parent: 3 });
    return json([{ id: 301, type: 'variation' }, { id: 302, type: 'variation' }, { id: 999, type: 'variation' }], { 'X-WP-TotalPages': '1' });
  });
  const variations = await client.fetchVariations([
    { id: 3, type: 'variable', variations: [{ id: 301 }, { id: 302 }, { id: 303 }] },
    { id: 4, type: 'simple' },
  ]);
  assert.deepEqual(
    variations.map((v) => v.id).sort(),
    [301, 302, 303],
  );
  assert.equal(calls[0]!.url.searchParams.get('type'), 'variation');

  const none = harness(() => json([]));
  assert.deepEqual(await none.client.fetchVariations([{ id: 1, type: 'simple' }]), []);
  assert.equal(none.calls.length, 0);
});

test('refuses a base URL with credentials', () => {
  assert.throws(() => createWooClient({ baseUrl: 'https://u:p@shop.example.com' }), /credentials/);
});

test('retryAfterMs', () => {
  assert.equal(retryAfterMs('3', 1), 3000);
  assert.equal(retryAfterMs('9999', 1), 60_000);
  assert.equal(retryAfterMs(null, 1234), 1234);
  assert.equal(retryAfterMs('soon', 1234), 1234);
});

test('parseSnapshot accepts the saved format and a bare object; rejects bad input', () => {
  const s = parseSnapshot(JSON.stringify({ products: [{ id: 1 }, { id: 'x' }], categories: [{ id: 2 }] }));
  assert.deepEqual([s.products.length, s.categories.length, s.variations.length, s.source.url], [1, 1, 0, null]);
  assert.throws(() => parseSnapshot('nope'), /valid JSON/);
  assert.throws(() => parseSnapshot('[]'), /object/);
  assert.throws(() => parseSnapshot('{"products": 3}'), /must be a list/);
});
