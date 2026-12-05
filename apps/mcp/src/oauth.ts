import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { env, isAllowedRedirect, publicHost, storefrontHost } from './env';
import { pkceMatches, sign, verify, type Audience, type Claims } from './tokens';
import { ApiError, api, apiGet } from './api';
import { CHECK_ICON, LOCK_ICON, connectHeader } from './brand';

/**
 * Two OAuth 2.1 authorization servers in one service, one per connector:
 *
 *   admin    issuer https://mcp…/          protects /mcp          staff password sign-in
 *   account  issuer https://mcp…/account   protects /account/mcp  shopper email-code sign-in + consent
 *
 * Each signs with its own key and stamps `aud` (see tokens.ts), so nothing issued by one is
 * accepted by the other. Both keep no state in memory: spent codes and refresh-token rotation live
 * in the API (mcp_used_codes, mcp_grants), so restarts and extra instances are safe, a code works
 * once, and a refresh token works once — reusing an old one revokes the whole connection.
 */

const REFRESH_TTL = 30 * 24 * 60 * 60; // 30 days, sliding (each refresh issues a new one)
const CODE_TTL = 60;
const TXN_TTL = 10 * 60;

export const ACCOUNT_SCOPES: Record<string, string> = {
  'orders:read': 'See your orders and their delivery tracking',
  'wishlist:write': 'See your wishlist and add or remove items',
};

interface Flavour {
  audience: Audience;
  /** Path prefix of this authorization server ('' = the service root). */
  base: string;
  /** The MCP endpoint it protects. */
  resourcePath: string;
  resourceName: string;
  scopesSupported: string[];
  accessTtl: number;
}

const ADMIN: Flavour = {
  audience: 'admin',
  base: '',
  resourcePath: '/mcp',
  resourceName: `${env.brandName} admin`,
  scopesSupported: ['admin:read'],
  accessTtl: 60 * 60,
};

const ACCOUNT: Flavour = {
  audience: 'account',
  base: '/account',
  resourcePath: '/account/mcp',
  resourceName: `${env.brandName} shopping account`,
  scopesSupported: Object.keys(ACCOUNT_SCOPES),
  // Short, so a connection the shopper revokes from their account page stops within minutes:
  // revocation is enforced at refresh.
  accessTtl: 15 * 60,
};

// ------------------------------------------------------------------------------------- pages

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// `redirectUri`: the client's validated callback. A sign-in form answers with a 303 to it, and Chrome applies
// `form-action` to that redirect too, so its origin must be allowed or the browser stops on our page.
function page(reply: FastifyReply, status: number, title: string, body: string, redirectUri?: unknown) {
  let formAction = "'self'";
  if (typeof redirectUri === 'string') {
    try {
      formAction += ` ${new URL(redirectUri).origin}`;
    } catch {
      /* unparseable: keep 'self' only */
    }
  }
  return reply
    .code(status)
    .header('content-type', 'text/html; charset=utf-8')
    .header('cache-control', 'no-store')
    .header('x-frame-options', 'DENY')
    .header('referrer-policy', 'no-referrer')
    .header('content-security-policy', `default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action ${formAction}; base-uri 'none'; frame-ancestors 'none'`)
    .send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>
:root{color-scheme:light;--ink:#000;--ink-2:#3D352C;--bg:#F6F0E4;--card:#FBF8F1;--line:#ECE3D1;--edge:#D9CCB4;--accent:#A16207;--btn:#1C1917;
--display:'Avenir Next','Century Gothic',system-ui,-apple-system,'Segoe UI',sans-serif}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;padding:32px 16px;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:440px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:36px 32px 28px;box-shadow:0 1px 2px rgba(61,53,44,.06),0 12px 32px -12px rgba(61,53,44,.18)}
.pair{display:flex;align-items:center;justify-content:center;gap:0;margin:0 0 24px}
.mark{width:56px;height:56px;border-radius:50%;display:grid;place-items:center;flex:none}
.mark img{width:56px;height:56px;border-radius:50%;display:block}
.mark-claude{background:none}
.mark-mono{background:var(--btn);color:#F6F0E4;font:700 22px/1 var(--display)}
.link{display:flex;align-items:center;width:96px}
.dash{flex:1;height:0;border-top:2px dotted var(--edge)}
.knot{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;background:var(--card);border:1px solid var(--edge);color:var(--accent);flex:none}
.eyebrow{margin:0 0 6px;text-align:center;font:600 11.5px/1.4 var(--display);letter-spacing:.14em;text-transform:uppercase;color:var(--accent)}
h1{font:700 23px/1.25 var(--display);letter-spacing:-.015em;margin:0 0 8px;text-align:center}
.lede{margin:0 0 22px;color:var(--ink-2);text-align:center;font-size:15px}
p{margin:0 0 16px;color:var(--ink-2)}
.caps{list-style:none;margin:0 0 6px;padding:14px 16px;border:1px solid var(--line);border-radius:12px;background:#fff}
.caps li.caps-title{display:block;font-size:12px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-2);margin:0 0 8px}
.caps li{display:grid;grid-template-columns:18px 1fr;gap:10px;align-items:start;font-size:14.5px;line-height:1.45;padding:4px 0;color:var(--ink)}
.caps li svg{margin-top:2px;color:#2F6B4A}
label{display:block;font-size:14px;font-weight:600;margin:16px 0 6px}
input[type=email],input[type=password],input[type=text]{width:100%;min-height:48px;padding:12px 14px;font:inherit;border:1px solid #BFB29C;border-radius:10px;background:#fff;color:var(--ink);transition:border-color .15s,box-shadow .15s}
input[type=email]:hover,input[type=password]:hover,input[type=text]:hover{border-color:var(--ink-2)}
input:focus{outline:none;border-color:var(--accent);box-shadow:0 0 0 3px rgba(161,98,7,.18)}
input[inputmode=numeric]{letter-spacing:.3em;font-size:20px;text-align:center}
fieldset{border:1px solid var(--line);border-radius:12px;margin:18px 0 0;padding:8px 14px 14px;background:#fff}
legend{font-size:14px;font-weight:600;padding:0 4px}
.perm{display:grid;grid-template-columns:20px 1fr;gap:10px;align-items:start;font-weight:400;margin:10px 0 0;font-size:15px;color:var(--ink)}
.perm input{width:18px;height:18px;margin:2px 0 0;accent-color:var(--btn)}
button{margin-top:22px;width:100%;min-height:50px;padding:13px;font:600 15.5px/1 var(--display);letter-spacing:.01em;border:0;border-radius:10px;background:var(--btn);color:#F6F0E4;cursor:pointer;transition:background .15s,transform .1s}
button:hover{background:#000}
button:active{transform:scale(.99)}
button.ghost{margin-top:10px;background:transparent;color:var(--ink);border:1px solid #BFB29C}
button.ghost:hover{background:#fff}
button:focus-visible,input:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.err{background:#F5D8D0;color:#B3261E;border-radius:10px;padding:11px 14px;margin:0 0 4px;font-size:14px}
.note{background:#F4E4BD;color:#8F5906;border-radius:10px;padding:11px 14px;margin:14px 0 0;font-size:13.5px;line-height:1.5}
.fine{font-size:13px;margin:18px 0 0;text-align:center}
.foot{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--ink-2);margin:0}
.foot b{font-weight:600;color:var(--ink)}
@media (max-width:420px){main{padding:28px 20px 22px;border-radius:16px}.link{width:72px}h1{font-size:21px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body><main>${body}</main>
<p class="foot">${LOCK_ICON}<span>Secure sign-in by <b>${esc(env.brandName)}</b> · ${esc(publicHost)}</span></p></body></html>`);
}

const invalidRequest = (reply: FastifyReply) =>
  page(reply, 400, 'Cannot connect', '<h1>Cannot connect</h1><p>This connection request is not valid. Remove the connector in your assistant and add it again.</p>');
const sessionExpired = (reply: FastifyReply) =>
  page(reply, 400, 'Session expired', '<h1>Session expired</h1><p>Go back to your assistant and start the connection again.</p>');

function tokenError(reply: FastifyReply, error: string, description?: string, status = 400) {
  return reply.code(status).header('cache-control', 'no-store').send({ error, error_description: description });
}

function redirectWith(reply: FastifyReply, redirectUri: string, params: Record<string, string | null | undefined>) {
  const target = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) target.searchParams.set(k, v);
  return reply.header('cache-control', 'no-store').redirect(target.toString(), 303);
}

// ------------------------------------------------------------------------------------- Supabase

async function supabaseAuth(path: string, body: unknown): Promise<Response> {
  return fetch(`${env.supabaseUrl}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: env.supabaseAnonKey, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
}

/** Verify email + password against Supabase Auth. Returns the user id, or null on any failure. */
async function passwordLogin(email: string, password: string): Promise<string | null> {
  const res = await supabaseAuth('token?grant_type=password', { email, password });
  if (!res.ok) return null;
  const json = (await res.json()) as { user?: { id?: string } };
  return json.user?.id ?? null;
}

// ------------------------------------------------------------------------------------- shared server

/**
 * Discovery, registration and the token endpoint, which work the same for both connectors.
 * The sign-in screens differ and are registered by adminSignIn / accountSignIn below.
 */
function authorizationServer(app: FastifyInstance, f: Flavour) {
  const issuer = `${env.publicUrl}${f.base}`;

  const protectedResource = async () => ({
    resource: `${env.publicUrl}${f.resourcePath}`,
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: f.scopesSupported,
    resource_name: f.resourceName,
  });
  app.get(`/.well-known/oauth-protected-resource${f.resourcePath}`, protectedResource);
  if (f.audience === 'admin') app.get('/.well-known/oauth-protected-resource', protectedResource);

  const metadata = async () => ({
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    registration_endpoint: `${issuer}/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: f.scopesSupported,
  });
  // RFC 8414 puts a path issuer's metadata at /.well-known/…/<path>; some clients instead look
  // under the issuer itself, so serve both.
  app.get(`/.well-known/oauth-authorization-server${f.base}`, metadata);
  if (f.base) app.get(`${f.base}/.well-known/oauth-authorization-server`, metadata);

  // Dynamic client registration (RFC 7591). Stateless: the client id *is* the signed registration.
  app.post(`${f.base}/register`, { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const body = (req.body ?? {}) as { redirect_uris?: unknown; client_name?: unknown };
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
    if (uris.length === 0 || uris.length > 5 || !uris.every((u) => typeof u === 'string' && isAllowedRedirect(u, f.audience))) {
      return tokenError(reply, 'invalid_redirect_uri', 'redirect_uris must be callbacks of a supported assistant or loopback');
    }
    const name = typeof body.client_name === 'string' && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : 'AI assistant';
    const clientId = sign(f.audience, 'client', { redirect_uris: uris, client_name: name });
    return reply.code(201).send({
      client_id: clientId,
      client_name: name,
      redirect_uris: uris,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    });
  });

  app.post(`${f.base}/token`, { config: { rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = (req.body ?? {}) as Record<string, string | undefined>;

    const issue = (sub: string, gid: string, clientId: unknown, scopes: string[], refreshJti: string) => ({
      access_token: sign(f.audience, 'access', { sub, gid, scope: scopes.join(' ') }, f.accessTtl),
      token_type: 'Bearer',
      expires_in: f.accessTtl,
      refresh_token: sign(f.audience, 'refresh', { sub, gid, client_id: clientId, jti: refreshJti }, REFRESH_TTL),
      scope: scopes.join(' '),
    });

    if (b.grant_type === 'authorization_code') {
      const code = verify(f.audience, b.code, 'code');
      if (!code) return tokenError(reply, 'invalid_grant', 'Code is invalid or expired');
      if (code.client_id !== b.client_id || code.redirect_uri !== b.redirect_uri) {
        return tokenError(reply, 'invalid_grant', 'Code was issued to a different client');
      }
      if (!pkceMatches(b.code_verifier, code.code_challenge)) {
        return tokenError(reply, 'invalid_grant', 'PKCE verification failed');
      }
      const client = verify(f.audience, code.client_id, 'client');
      const scopes = (code.scopes as string[] | undefined) ?? f.scopesSupported;
      const refreshJti = randomUUID();
      try {
        // Spends the code and opens the grant in one transaction; a second use gets 409.
        const { grantId } = await api<{ grantId: string }>({ kind: 'service' }, '/v1/internal/mcp/grants', {
          method: 'POST',
          body: {
            codeJti: code.jti,
            codeExp: code.exp ?? Math.floor(Date.now() / 1000) + CODE_TTL,
            subjectId: code.sub,
            audience: f.audience,
            clientName: String(client?.client_name ?? 'AI assistant'),
            scopes,
            refreshJti,
          },
        });
        return reply.header('cache-control', 'no-store').send(issue(String(code.sub), grantId, code.client_id, scopes, refreshJti));
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) return tokenError(reply, 'invalid_grant', 'Code already used');
        req.log.error(err);
        return tokenError(reply, 'server_error', 'Try again shortly', 503);
      }
    }

    if (b.grant_type === 'refresh_token') {
      const rt = verify(f.audience, b.refresh_token, 'refresh');
      if (!rt || !rt.gid || (b.client_id && rt.client_id !== b.client_id)) {
        return tokenError(reply, 'invalid_grant', 'Refresh token is invalid or expired');
      }
      if (f.audience === 'admin') {
        // Still an active staff member? Without this a removed admin could refresh for 30 days.
        try {
          await apiGet(String(rt.sub), '/v1/admin/me');
        } catch (err) {
          if (err instanceof ApiError && (err.status === 403 || err.status === 401)) {
            return tokenError(reply, 'invalid_grant', 'Access has been revoked');
          }
          req.log.error(err);
          return tokenError(reply, 'server_error', 'Try again shortly', 503);
        }
      }
      const newJti = randomUUID();
      try {
        const grant = await api<{ subjectId: string; scopes: string[] }>(
          { kind: 'service' },
          `/v1/internal/mcp/grants/${encodeURIComponent(String(rt.gid))}/rotate`,
          { method: 'POST', body: { oldJti: rt.jti, newJti, audience: f.audience } },
        );
        return reply
          .header('cache-control', 'no-store')
          .send(issue(grant.subjectId, String(rt.gid), rt.client_id, grant.scopes, newJti));
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          return tokenError(reply, 'invalid_grant', 'This refresh token was already used, so the connection was closed for safety. Connect again.');
        }
        if (err instanceof ApiError && (err.status === 410 || err.status === 400)) {
          return tokenError(reply, 'invalid_grant', 'This connection has been revoked. Connect again.');
        }
        req.log.error(err);
        return tokenError(reply, 'server_error', 'Try again shortly', 503);
      }
    }

    return tokenError(reply, 'unsupported_grant_type');
  });
}

/** Validates an /authorize request. Returns the client and redirect URI, or null. */
function readAuthorizeRequest(f: Flavour, q: Record<string, string | undefined>) {
  const client = verify(f.audience, q.client_id, 'client');
  const redirectUri = q.redirect_uri;
  // Never redirect to an unverified URI: bad client / redirect errors are shown, not bounced.
  if (!client || !redirectUri || !(client.redirect_uris as string[]).includes(redirectUri)) return null;
  if (q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !q.code_challenge) return null;
  return { client, redirectUri };
}

function issueCode(f: Flavour, reply: FastifyReply, txn: Claims, sub: string, scopes: string[]) {
  const code = sign(
    f.audience,
    'code',
    { sub, client_id: txn.client_id, redirect_uri: txn.redirect_uri, code_challenge: txn.code_challenge, scopes },
    CODE_TTL,
  );
  return redirectWith(reply, String(txn.redirect_uri), { code, state: txn.state as string | null });
}

// ------------------------------------------------------------------------------------- admin sign-in

function adminSignIn(app: FastifyInstance) {
  const f = ADMIN;

  function loginPage(reply: FastifyReply, clientName: string, txn: string, redirectUri: unknown, error?: string, email = '') {
    return page(
      reply,
      error ? 401 : 200,
      `Connect to ${env.brandName}`,
      `${(() => {
        const h = connectHeader(clientName, redirectUri);
        return `${h.pair}
<p class="eyebrow">Store admin connector</p>
<h1>Connect ${h.client} to ${esc(env.brandName)}</h1>
<p class="lede">Sign in with your admin account to let ${h.client} work with your store.</p>
<ul class="caps"><li class="caps-title">${h.client} will be able to</li>
<li>${CHECK_ICON}<span>View orders, returns, products and customers</span></li>
<li>${CHECK_ICON}<span>Refresh tracking, resend order messages and moderate reviews</span></li></ul>
<p class="note">It can never refund, cancel orders, book shipments or change settings and staff.</p>`;
      })()}
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
<form method="post" action="/authorize" autocomplete="on">
<input type="hidden" name="txn" value="${esc(txn)}">
<label for="email">Admin email</label>
<input id="email" name="email" type="email" required autocomplete="username" value="${esc(email)}">
<label for="password">Password</label>
<input id="password" name="password" type="password" required autocomplete="current-password">
<button type="submit">Sign in and allow</button>
</form>
<p class="fine">Only active ${esc(env.brandName)} staff can connect. Remove the connector in your assistant at any time to revoke access.</p>`,
      redirectUri,
    );
  }

  app.get('/authorize', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const ok = readAuthorizeRequest(f, q);
    if (!ok) return invalidRequest(reply);
    const txn = sign(
      f.audience,
      'txn',
      { client_id: q.client_id, redirect_uri: ok.redirectUri, code_challenge: q.code_challenge, state: q.state ?? null },
      TXN_TTL,
    );
    return loginPage(reply, String(ok.client.client_name ?? 'An MCP client'), txn, ok.redirectUri);
  });

  app.post('/authorize', { config: { rateLimit: { max: 8, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = (req.body ?? {}) as { txn?: string; email?: string; password?: string };
    const txn = verify(f.audience, b.txn, 'txn');
    const client = txn ? verify(f.audience, txn.client_id, 'client') : null;
    if (!txn || !client) return sessionExpired(reply);
    const email = (b.email ?? '').trim().toLowerCase();
    const fail = (msg: string) => loginPage(reply, String(client.client_name ?? 'An MCP client'), b.txn!, txn.redirect_uri, msg, email);
    if (!email || !b.password) return fail('Enter your email and password.');

    let userId: string | null = null;
    try {
      userId = await passwordLogin(email, b.password);
      if (userId) await apiGet(userId, '/v1/admin/me'); // 403 unless an active staff member
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 401)) userId = null;
      else {
        req.log.error(err);
        return fail('Could not reach the store right now. Try again in a minute.');
      }
    }
    // One message for wrong password and not-staff, so it cannot be used to probe which emails are staff.
    if (!userId) return fail(`Wrong email or password, or this account is not active ${env.brandName} staff.`);
    return issueCode(f, reply, txn, userId, f.scopesSupported);
  });
}

// ------------------------------------------------------------------------------------- shopper sign-in

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function accountSignIn(app: FastifyInstance) {
  const f = ACCOUNT;
  const hostOf = (uri: unknown) => {
    try {
      return new URL(String(uri)).host;
    } catch {
      return '';
    }
  };

  function intro(txn: Claims, clientName: string) {
    const h = connectHeader(clientName, txn.redirect_uri);
    return `${h.pair}
<h1>Connect ${h.client} to your ${esc(env.brandName)} account</h1>
<p class="lede">${h.client} <span style="white-space:nowrap">(${esc(hostOf(txn.redirect_uri))})</span> is asking to connect. Sign in with the email you use on ${esc(storefrontHost)}.</p>`;
  }

  function emailPage(reply: FastifyReply, txnToken: string, txn: Claims, clientName: string, error?: string, email = '') {
    return page(
      reply,
      error ? 400 : 200,
      `Connect to ${env.brandName}`,
      `${intro(txn, clientName)}
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
<form method="post" action="/account/authorize/email">
<input type="hidden" name="txn" value="${esc(txnToken)}">
<label for="email">Email for your ${esc(env.brandName)} account</label>
<input id="email" name="email" type="email" required autocomplete="email" value="${esc(email)}">
<button type="submit">Email me a sign-in code</button>
</form>
<form method="post" action="/account/authorize/deny">
<input type="hidden" name="txn" value="${esc(txnToken)}">
<button type="submit" class="ghost">Cancel</button>
</form>
<p class="fine">Browsing products needs no sign-in. You can disconnect this assistant at any time from your account page on ${esc(storefrontHost)}.</p>`,

      txn.redirect_uri,
    );
  }

  function codePage(reply: FastifyReply, txnToken: string, txn: Claims, clientName: string, error?: string) {
    const requested = (txn.scopes as string[]) ?? [];
    const perms = requested
      .map(
        (s) => `<label class="perm"><input type="checkbox" name="scope" value="${esc(s)}" checked><span>${esc(ACCOUNT_SCOPES[s] ?? s)}</span></label>`,
      )
      .join('');
    return page(
      reply,
      error ? 400 : 200,
      'Approve access',
      `${intro(txn, clientName)}
${error ? `<div class="err" role="alert">${esc(error)}</div>` : ''}
<form method="post" action="/account/authorize/verify">
<input type="hidden" name="txn" value="${esc(txnToken)}">
<label for="code">Code sent to ${esc(String(txn.email))}</label>
<input id="code" name="code" type="text" inputmode="numeric" pattern="[0-9]{6,10}" maxlength="10" required autocomplete="one-time-code">
<fieldset><legend>Allow this assistant to</legend>${perms}</fieldset>
<p class="note">It can never pay, place an order, or change your address. Checkout always happens on ${esc(storefrontHost)}.</p>
<button type="submit">Approve and connect</button>
</form>
<form method="post" action="/account/authorize/deny">
<input type="hidden" name="txn" value="${esc(txnToken)}">
<button type="submit" class="ghost">Cancel</button>
</form>`,

      txn.redirect_uri,
    );
  }

  /** The txn token for a given step, and the client it belongs to. */
  function readTxn(token: unknown, step: 'email' | 'code') {
    const txn = verify(f.audience, token, 'txn');
    if (!txn || txn.step !== step) return null;
    const client = verify(f.audience, txn.client_id, 'client');
    if (!client) return null;
    return { txn, clientName: String(client.client_name ?? 'An AI assistant') };
  }

  app.get('/account/authorize', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const ok = readAuthorizeRequest(f, q);
    if (!ok) return invalidRequest(reply);
    const asked = (q.scope ?? '').split(/\s+/).filter((s) => s in ACCOUNT_SCOPES);
    const scopes = asked.length ? asked : f.scopesSupported;
    const claims = { client_id: q.client_id, redirect_uri: ok.redirectUri, code_challenge: q.code_challenge, state: q.state ?? null, scopes, step: 'email' };
    const token = sign(f.audience, 'txn', claims, TXN_TTL);
    return emailPage(reply, token, verify(f.audience, token, 'txn')!, String(ok.client.client_name ?? 'An AI assistant'));
  });

  app.post('/account/authorize/email', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = (req.body ?? {}) as { txn?: string; email?: string };
    const t = readTxn(b.txn, 'email');
    if (!t) return sessionExpired(reply);
    const email = (b.email ?? '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return emailPage(reply, b.txn!, t.txn, t.clientName, 'Enter a valid email address.', email);

    // Same sign-in as the website: a one-time code by email, creating the account if it is new.
    let res: Response;
    try {
      res = await supabaseAuth('otp', { email, create_user: true });
    } catch (err) {
      req.log.error(err);
      return emailPage(reply, b.txn!, t.txn, t.clientName, 'Could not send the code right now. Try again in a minute.', email);
    }
    if (!res.ok) {
      const msg = res.status === 429 ? 'Too many codes requested. Wait a minute, then try again.' : 'Could not send the code. Check the address and try again.';
      return emailPage(reply, b.txn!, t.txn, t.clientName, msg, email);
    }
    const { iat: _i, exp: _e, jti: _j, typ: _t, aud: _a, ...rest } = t.txn;
    const next = sign(f.audience, 'txn', { ...rest, email, step: 'code' }, TXN_TTL);
    return codePage(reply, next, verify(f.audience, next, 'txn')!, t.clientName);
  });

  app.post('/account/authorize/verify', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const b = (req.body ?? {}) as { txn?: string; code?: string; scope?: string | string[] };
    const t = readTxn(b.txn, 'code');
    if (!t) return sessionExpired(reply);
    const requested = (t.txn.scopes as string[]) ?? [];
    const picked = (Array.isArray(b.scope) ? b.scope : b.scope ? [b.scope] : []).filter((s) => requested.includes(s));
    const code = (b.code ?? '').replace(/\s+/g, '');
    if (!/^[0-9]{6,10}$/.test(code)) return codePage(reply, b.txn!, t.txn, t.clientName, 'Enter the code from the email.');
    if (!picked.length) return codePage(reply, b.txn!, t.txn, t.clientName, 'Tick at least one permission, or cancel.');

    let userId: string | null = null;
    try {
      const res = await supabaseAuth('verify', { type: 'email', email: t.txn.email, token: code });
      if (res.ok) userId = ((await res.json()) as { user?: { id?: string } }).user?.id ?? null;
    } catch (err) {
      req.log.error(err);
      return codePage(reply, b.txn!, t.txn, t.clientName, 'Could not check the code right now. Try again in a minute.');
    }
    if (!userId) return codePage(reply, b.txn!, t.txn, t.clientName, 'That code is wrong or has expired. Check the latest email, or start again.');
    return issueCode(f, reply, t.txn, userId, picked);
  });

  app.post('/account/authorize/deny', async (req, reply) => {
    const b = (req.body ?? {}) as { txn?: string };
    const txn = verify(f.audience, b.txn, 'txn');
    if (!txn) return sessionExpired(reply);
    return redirectWith(reply, String(txn.redirect_uri), { error: 'access_denied', state: txn.state as string | null });
  });
}

export async function oauthRoutes(app: FastifyInstance) {
  authorizationServer(app, ADMIN);
  adminSignIn(app);
  authorizationServer(app, ACCOUNT);
  accountSignIn(app);
}

/** Verifies a bearer access token for one connector. Returns the claims or null. */
export function readBearer(req: FastifyRequest, audience: Audience): Claims | null {
  const header = req.headers.authorization;
  return header?.startsWith('Bearer ') ? verify(audience, header.slice(7), 'access') : null;
}

export const RESOURCE_METADATA = {
  admin: `${env.publicUrl}/.well-known/oauth-protected-resource`,
  account: `${env.publicUrl}/.well-known/oauth-protected-resource/account/mcp`,
};
