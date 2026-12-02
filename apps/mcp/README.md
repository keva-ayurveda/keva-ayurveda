# CARIBOUELK MCP server

One service, three MCP endpoints:

| Endpoint | Who | Sign-in | Tools |
|---|---|---|---|
| `/mcp` | Store admin, in Claude | Admin email + password, active staff only | 22: 17 read-only, 5 audited low-risk writes |
| `/shop/mcp` | Any shopper's assistant | None | 7: browse, size, delivery, policies, tracking, cart link |
| `/account/mcp` | A shopper's assistant on their own account | Email code + consent screen | The 7 above plus orders and wishlist |

Not available to any assistant, by design: payment, placing or cancelling orders, refunds, Delhivery booking,
returns decisions, discounts, addresses, product edits, staff and settings.

## How it fits together

```
Claude ─────OAuth (admin)────▶ /mcp          ─x-mcp-assertion─▶ apps/api /v1/admin/*  (allowlist + audit)
Any assistant ──────────────▶ /shop/mcp     ─────────────────▶ apps/api public routes
ChatGPT, Claude ─OAuth (account)▶ /account/mcp ─x-mcp-customer──▶ apps/api customer routes (allowlist + audit)
                                   │
                                   └─ /v1/internal/mcp/* (service key): spent codes, grants, refresh rotation
```

- **It never touches the database.** Every tool goes through the API, so prices, stock rules and auditing stay
  in one place. Every call carries `x-mcp-service-key` (= `MCP_SERVICE_SECRET`), which exempts this service from
  the API's per-IP limit; it applies its own limits instead (per admin, per shopper, per IP).
- **Two authorization servers, kept apart.** Admin: issuer `/`. Account: issuer `/account`
  (metadata at `/.well-known/oauth-authorization-server/account`). Each signs tokens with its own key derived
  from `MCP_SIGNING_SECRET` and stamps `aud`, so a shopper's token, client id or code is useless on `/mcp`.
- **OAuth state lives in the API**, in `mcp_used_codes` and `mcp_grants`:
  - an authorization code can be exchanged once, across restarts and instances;
  - each refresh token works once. Refreshing swaps the grant's `refresh_jti`; presenting an older refresh
    token revokes the whole grant (`revoked_reason = 'refresh_token_reuse'`);
  - access tokens: admin 1 hour, account 15 minutes. Refresh tokens: 30 days, sliding.
- **Admin**: `requireStaff` re-checks the staff row on every call; the API's `MCP_ALLOWED` is a
  deny-by-default route allowlist with body guards, and every write gets an `audit_log` row first.
- **Shoppers (account)**: sign in with the same 6-digit email code as the website (Supabase), then tick the
  permissions to grant. The API honours `x-mcp-customer` only on `CUSTOMER_MCP_ROUTES`
  ([apps/api/src/lib/mcp.ts](../api/src/lib/mcp.ts)), each mapped to a permission:

  | Permission | Routes |
  |---|---|
  | `orders:read` | `GET /v1/orders`, `GET /v1/orders/:id` |
  | `wishlist:write` | `GET`, `POST /v1/account/wishlist`, `DELETE /v1/account/wishlist/:productId` |

  Writes are audited as `mcp-account:<METHOD> <route>`. Shoppers see and disconnect assistants under
  **Account → Connected AI apps** on the storefront; the assistant stops at its next refresh (≤ 15 minutes).
- **Cart links**: `create_cart_link` builds a normal cart through the public cart API and returns
  `https://caribouelk.com/cart/open?utm_source=ai-agent&utm_medium=mcp&utm_campaign=<connector>#c=<cartId>.<token>`.
  The cart token rides in the fragment, so it never reaches a server log. The storefront page stores it and opens
  `/cart`; the shopper pays there. Stock is not held.
- **Size advice** uses a copy of the charts in `apps/storefront/components/SizeGuide.tsx` (`src/sizes.ts`).
  Change both together.

## Connect

- **Store admin:** Claude → Settings → Connectors → Add custom connector → `https://mcp.caribouelk.com/mcp`.
- **Shoppers, browsing only:** `https://mcp.caribouelk.com/shop/mcp`.
- **Shoppers, with their account:** `https://mcp.caribouelk.com/account/mcp`. Allowed assistant callbacks:
  Claude, ChatGPT (`https://chatgpt.com/connector_platform_oauth_redirect`) and loopback. Add more with
  `MCP_ACCOUNT_ALLOWED_REDIRECTS` (comma-separated, replaces the default list) after checking that assistant's
  documented callback URL.

## Run locally

```
MCP_SERVICE_SECRET=<32+ chars>   # also exported to the API process
MCP_SIGNING_SECRET=<32+ chars>
MCP_PUBLIC_URL=http://localhost:4100 API_URL=http://localhost:4000 STOREFRONT_URL=http://localhost:3000
SUPABASE_URL=… SUPABASE_ANON_KEY=…
pnpm --filter api dev & pnpm --filter mcp dev
npx @modelcontextprotocol/inspector   # Streamable HTTP → http://localhost:4100/shop/mcp (or /mcp, /account/mcp)
```

The API needs migration `0012` (`mcp_grants`, `mcp_used_codes`): `pnpm --filter @store/db migrate`.

`pnpm --filter mcp test` runs the token, audience, PKCE, masking, redirect and size-advice unit tests.

## Adding a tool

- **Admin write:** add `<METHOD> <route>` to `MCP_ALLOWED` in the API's `auth.ts` (with a body guard if the route
  does more than the MCP should), register it in `src/tools.ts` with the `write` option, and test the refusal path.
- **Shopper account tool:** add the route to `CUSTOMER_MCP_ROUTES` with the permission it needs, register it in
  `src/shop-tools.ts` with `scope`, and confirm a token without that permission is refused.
- **New shopper permission:** add it to `ACCOUNT_SCOPES` (`src/oauth.ts`), the API's `SCOPES` set
  (`routes/mcp.ts`) and `PERMISSION_LABEL` in the storefront's `ConnectedApps.tsx`.
