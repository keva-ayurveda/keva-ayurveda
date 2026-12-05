import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';

process.env.MCP_PUBLIC_URL = 'https://mcp.test';
process.env.API_URL = 'https://api.test';
process.env.STOREFRONT_URL = 'https://shop.test';
process.env.MCP_SERVICE_SECRET = 's'.repeat(40);
process.env.MCP_SIGNING_SECRET = 'k'.repeat(40);
process.env.SUPABASE_URL = 'https://x.supabase.co';
process.env.SUPABASE_ANON_KEY = 'anon';

const { sign, verify, pkceMatches, mcpAssertion, customerAssertion } = await import('./tokens');
const { maskContacts, maskPhone, maskEmail } = await import('./mask');
const { isAllowedRedirect } = await import('./env');
const { recommendSize, resolveFit } = await import('./sizes');

test('signed token round-trips and is type-bound', () => {
  const t = sign('admin', 'access', { sub: 'u1' }, 60);
  assert.equal(verify('admin', t, 'access')?.sub, 'u1');
  assert.equal(verify('admin', t, 'refresh'), null, 'an access token must not verify as a refresh token');
  assert.equal(verify('admin', t, 'code'), null);
});

test('tokens are audience-bound: a shopper token never works on the admin connector', () => {
  const shopper = sign('account', 'access', { sub: 'shopper' }, 60);
  assert.equal(verify('account', shopper, 'access')?.sub, 'shopper');
  assert.equal(verify('admin', shopper, 'access'), null);
  const admin = sign('admin', 'client', { redirect_uris: ['https://claude.ai/api/mcp/auth_callback'] });
  assert.equal(verify('account', admin, 'client'), null, 'an admin client id is not an account client id');
});

test('a caller-chosen jti is kept (refresh rotation needs it)', () => {
  const t = sign('account', 'refresh', { sub: 'u', jti: '11111111-1111-4111-8111-111111111111' }, 60);
  assert.equal(verify('account', t, 'refresh')?.jti, '11111111-1111-4111-8111-111111111111');
});

test('tampered or expired tokens are rejected', () => {
  const t = sign('admin', 'access', { sub: 'u1' }, 60);
  const [body, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, 'base64url').toString()), sub: 'admin' })).toString('base64url');
  assert.equal(verify('admin', `${forged}.${sig}`, 'access'), null);
  assert.equal(verify('admin', sign('admin', 'access', { sub: 'u1' }, -5), 'access'), null);
  assert.equal(verify('admin', 'garbage', 'access'), null);
  assert.equal(verify('admin', undefined, 'access'), null);
});

test('PKCE S256', () => {
  const verifier = 'a'.repeat(50);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  assert.ok(pkceMatches(verifier, challenge));
  assert.ok(!pkceMatches('b'.repeat(50), challenge));
  assert.ok(!pkceMatches('short', challenge));
});

test('staff assertion has the shape the API expects', () => {
  const [id, exp, mac] = mcpAssertion('user-1').split('.');
  assert.equal(id, 'user-1');
  assert.ok(Number(exp) > Date.now());
  assert.match(mac!, /^[0-9a-f]{64}$/);
});

test('customer assertion has the shape and MAC the API expects', () => {
  const header = customerAssertion('user-2', ['orders:read', 'wishlist:write']);
  const [id, scopes, exp, mac] = header.split('.');
  assert.equal(id, 'user-2');
  assert.equal(scopes, 'orders:read,wishlist:write');
  assert.ok(Number(exp) > Date.now());
  const expected = createHmac('sha256', 's'.repeat(40)).update(`customer:user-2:${scopes}:${exp}`).digest('hex');
  assert.equal(mac, expected);
  // A staff assertion's MAC covers a different message, so it can't pass as a customer one.
  const staffMac = mcpAssertion('user-2').split('.')[2];
  assert.notEqual(staffMac, mac);
});

test('contacts are masked recursively', () => {
  const out = maskContacts({ orders: [{ email: 'asha@gmail.com', phone: '+919876543210', note: 'x' }] });
  assert.equal(out.orders[0]!.email, 'a***@gmail.com');
  assert.equal(out.orders[0]!.phone, '********3210');
  assert.equal(maskEmail('bad'), '***');
  assert.equal(maskPhone('12'), '****');
});

test('redirect allowlists are per connector', () => {
  assert.ok(isAllowedRedirect('https://claude.ai/api/mcp/auth_callback'));
  assert.ok(isAllowedRedirect('http://localhost:6274/oauth/callback'));
  assert.ok(!isAllowedRedirect('https://evil.example/cb'));
  assert.ok(!isAllowedRedirect('http://claude.ai/api/mcp/auth_callback'));
  assert.ok(!isAllowedRedirect('https://chatgpt.com/connector_platform_oauth_redirect'), 'ChatGPT is not an admin client');
  assert.ok(isAllowedRedirect('https://chatgpt.com/connector_platform_oauth_redirect', 'account'));
  assert.ok(isAllowedRedirect('https://claude.ai/api/mcp/auth_callback', 'account'));
  assert.ok(!isAllowedRedirect('https://evil.example/cb', 'account'));
});

test('fit follows the title, like the storefront', () => {
  assert.equal(resolveFit({ title: 'Boss Mode Oversized T-Shirt for Men', tags: ['polo'] }), 'oversized');
  assert.equal(resolveFit({ title: 'Half Zip Polo', tags: [] }), 'polo');
  assert.equal(resolveFit({ title: 'Plain tee', tags: [] }), 'regular');
});

test('size advice', () => {
  assert.equal(recommendSize('oversized', { chestInches: 39 }).size, 'M'); // 39 + 10 ease → 49" garment
  assert.equal(recommendSize('oversized', { usualSize: 'L' }).size, 'L');
  assert.equal(recommendSize('oversized', { usualSize: 'L', preferLoose: true }).size, 'XL');
  assert.equal(recommendSize('regular', { chestInches: 38 }).size, 'M'); // 37–38
  assert.equal(recommendSize('regular', { chestCm: 100 }).size, 'L'); // 39.4" → 39–40
  assert.equal(recommendSize('regular', { usualSize: 'S' }).size, 'S');
  assert.equal(recommendSize('oversized', { chestInches: 50 }).size, null, 'off the chart');
  assert.equal(recommendSize('polo', { usualSize: '2XL' }).size, null, 'sizes stop at XL');
});
