/**
 * Checks the Conversions API wiring against a real order, without placing one.
 *
 *   pnpm --filter api exec tsx scripts/verify-capi-payload.ts [orderNumber]
 *   pnpm --filter api exec tsx scripts/verify-capi-payload.ts [orderNumber] --send
 *
 * Default is a dry run: `fetch` is stubbed, so the payload is printed and nothing leaves the
 * machine. `--send` posts it for real, which is the only way to prove the token authenticates
 * and that Meta accepts the payload shape rather than rejecting it with a 400 nobody sees.
 *
 * --send refuses to run without META_CAPI_TEST_CODE. That is the safety property worth
 * keeping: a test-coded event lands in Events Manager's Test Events tab and is never counted
 * as a conversion, so this script cannot invent revenue in Ads Manager by being run twice, or
 * by being run at all. Read-only against the database either way — no order is created or
 * modified.
 */
import { config } from 'dotenv';
import { desc, eq } from 'drizzle-orm';

// The API's env lives at the monorepo root, not beside this script. This has to happen before
// @store/db is imported — it reads DATABASE_URL at module scope, and a static import
// would be hoisted above this call and see nothing.
config({ path: new URL('../../../.env', import.meta.url).pathname });
const { db, schema } = await import('@store/db');

const args = process.argv.slice(2);
const send = args.includes('--send');
const wanted = args.find((a) => !a.startsWith('--'));

let captured: { url: string; body: unknown } | null = null;
let reply: { status: number; text: string } | null = null;

if (send) {
  if (!process.env.META_PIXEL_ID || !process.env.META_CAPI_TOKEN) {
    console.error('--send needs META_PIXEL_ID and META_CAPI_TOKEN in the root .env');
    process.exit(1);
  }
  if (!process.env.META_CAPI_TEST_CODE) {
    console.error(
      '--send refuses to run without META_CAPI_TEST_CODE.\n' +
        'Without it the event counts as a real conversion in Ads Manager. Take the code from\n' +
        'Events Manager > your dataset > Test events > "Confirm your server\'s events are set up\n' +
        'correctly" (looks like TEST12345) and set it in the root .env.',
    );
    process.exit(1);
  }
  // Wrap rather than replace, so the real request goes out AND we can show what was sent.
  // The response is cloned before being handed back: a 2xx only means Meta accepted the
  // request, while `events_received` is what says it actually recorded the event — and the
  // difference is exactly where a silently-wrong integration hides.
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    captured = { url: String(url), body: JSON.parse(String(init?.body ?? '{}')) };
    const res = await realFetch(url as RequestInfo, init);
    reply = { status: res.status, text: await res.clone().text() };
    return res;
  }) as typeof fetch;
} else {
  // Dry run. Dummy credentials only so the module doesn't return early for want of config;
  // the stub means they are never used to authenticate anything.
  process.env.META_PIXEL_ID = process.env.META_PIXEL_ID || '871243642205742';
  process.env.META_CAPI_TOKEN = process.env.META_CAPI_TOKEN || 'DUMMY_TOKEN_NOT_SENT';
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    captured = { url: String(url), body: JSON.parse(String(init?.body ?? '{}')) };
    return new Response('{"events_received":1,"dry_run":true}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

const { sendPurchaseEvent } = await import('../src/lib/meta-capi');

if (!db) throw new Error('DATABASE_URL not configured');

const [order] = wanted
  ? await db.select().from(schema.orders).where(eq(schema.orders.orderNumber, wanted)).limit(1)
  : await db.select().from(schema.orders).orderBy(desc(schema.orders.createdAt)).limit(1);

if (!order) {
  console.log('No orders in the database — nothing to inspect.');
  process.exit(0);
}

console.log(send ? '── SENDING (test-coded) ──' : '── DRY RUN (nothing sent) ──');
console.log(
  `Order ${order.orderNumber}  method=${order.paymentMethod}  total=${order.totalAmount} paise`,
);
if (send) console.log(`test_event_code=${process.env.META_CAPI_TEST_CODE}`);

await sendPurchaseEvent(order.id, { ip: '203.0.113.7', userAgent: 'VerifyScript/1.0' }, {
  info: (m) => console.log('  log:', m),
  error: (e) => console.log('  err:', e),
});

if (!captured) {
  console.log('\nNo request was attempted — the module returned early (missing pixel id/token,');
  console.log('no database, or the order had nothing to match on).');
  process.exit(0);
}

const c = captured as { url: string; body: unknown };
console.log('\nEndpoint:', c.url.replace(/access_token=[^&]*/, 'access_token=<redacted>'));
console.log('\nPayload:');
console.log(JSON.stringify(c.body, null, 2));
if (send) {
  const r = reply as { status: number; text: string } | null;
  console.log(`\nMeta response (HTTP ${r?.status ?? '?'}):`);
  console.log(r?.text ?? '(none captured)');
  let received: unknown;
  try {
    received = JSON.parse(r?.text ?? '{}')?.events_received;
  } catch {
    received = undefined;
  }
  console.log(
    received === 1
      ? '\nevents_received=1 — Meta recorded it. Look for it in Test events, marked Server.\n' +
          'It will NOT count as a conversion while the test code is set.'
      : '\nevents_received was not 1 — the event was NOT recorded. Read the response above.',
  );
}
process.exit(0);
