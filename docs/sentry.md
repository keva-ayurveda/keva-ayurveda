# Sentry: errors, tracing, logs and the latency dashboard

One Sentry project per app, in the client's own Sentry organisation. Each app is **off until its DSN is set**, so a
client without Sentry runs the same code unchanged. Nothing client-specific is in the code: DSNs, org, project and
sample rates all come from the environment.

| App | Sentry project (platform) | Where it starts | DSN variable |
| --- | --- | --- | --- |
| API (Fastify on Node, Render) | `api` (node-fastify) | `apps/api/src/instrument.ts`, loaded first by `src/index.ts` | `SENTRY_DSN` |
| Storefront (Next.js, Vercel) | `storefront` (javascript-nextjs) | `apps/storefront/src/instrumentation-client.ts` (browser), `sentry.server.config.ts` + `instrumentation.ts` (server) | `NEXT_PUBLIC_SENTRY_DSN` |
| Admin (Vite + React, Vercel) | `admin` (javascript-react) | `apps/admin/src/instrument.ts`, imported first by `main.tsx` | `VITE_SENTRY_DSN` |

Keva's organisation: `keva-ayurveda` (https://keva-ayurveda.sentry.io). All three DSNs are public identifiers, not
secrets; the only secret is `SENTRY_AUTH_TOKEN` (source-map upload at build time).

## What each app sends

**API**
- Errors: every request that ends in a 5xx (the Fastify integration skips 3xx/4xx), plus uncaught errors in jobs.
- Traces: every request locally; `SENTRY_TRACES_SAMPLE_RATE` of them in production (default `0.25`). The route
  pattern (`GET /v1/orders/:number`) is the transaction name, with child spans for Postgres queries and outbound
  HTTP calls (Razorpay, Shiprocket, Supabase, Meta). `GET /health` is dropped.
- Logs: pino lines at `warn` and above, tied to the request's trace. `info` stays in Render's logs.
- Privacy: no bodies, cookies, query strings, bound SQL values or stack locals; `x-cart-token` and forwarding
  headers are filtered; emails and long digit runs in error messages are replaced before sending
  (`beforeSend` in `instrument.ts`). Same rule as `lib/log-redact.ts`.

**Storefront**
- Browser: unhandled errors, errors caught by `error.tsx` / `global-error.tsx`, page-load and navigation traces
  (10% in production). Events go through the site's own origin (`tunnel: true`, answered by
  `serveTunnelIntegration` on the server), so ad blockers do not drop them.
- Server: errors from server components, route handlers and `proxy.ts` (`onRequestError`), traces at 10%.
- Session Replay **only on the checkout flow** (`/cart`, `/checkout`, `/checkout/confirmation/...`):
  `components/analytics/checkout-replay.tsx` adds the integration on those pages, so the replay code loads there
  and nowhere else. Full session once started, always on an error; text and inputs masked, media blocked. The free
  plan includes 50 replays a month; lower `replaysSessionSampleRate` in `instrumentation-client.ts` if that runs out.
- Source maps: `withSentryConfig` in `next.config.ts` uploads them when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and
  `SENTRY_PROJECT` are present at build time, then deletes them from the output.

**Admin**
- Unhandled errors, a top-level `Sentry.ErrorBoundary` (a one-line message instead of a blank page), and
  navigation traces named by route pattern (`/orders/:id`), 20% in production. No replay.
- Source maps: the Sentry Vite plugin runs only when `SENTRY_AUTH_TOKEN` is set; maps are hidden, uploaded, deleted.

### Distributed tracing into the API

The API allows the `sentry-trace` and `baggage` headers in CORS (`apps/api/src/server.ts`). Browsers only send them
when `NEXT_PUBLIC_SENTRY_TRACE_API=true` (storefront) / `VITE_SENTRY_TRACE_API=true` (admin). Turn those on **after**
the API build that allows the headers is live, or every cart, checkout and admin call fails its CORS preflight.

## Environment variables

| Where | Variables |
| --- | --- |
| Render (API) | `SENTRY_DSN`; optional `SENTRY_TRACES_SAMPLE_RATE`, `SENTRY_ENVIRONMENT`. Release = `RENDER_GIT_COMMIT` (set by Render). |
| Vercel (storefront) | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT=storefront`, `SENTRY_AUTH_TOKEN` (sensitive); optional `NEXT_PUBLIC_SENTRY_TRACE_API`. |
| Vercel (admin) | `VITE_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT=admin`, `SENTRY_AUTH_TOKEN` (sensitive); optional `VITE_SENTRY_TRACE_API`. |
| Local | root `.env` (API), `apps/storefront/.env.development.local`, `apps/admin/.env.local`. See `.env.example`. |

Turborepo runs the Vercel builds in strict env mode, so `turbo.json` lists `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and
`SENTRY_PROJECT` in `globalPassThroughEnv`. Without that the build still succeeds, but both plugins log "No auth
token provided" and upload nothing; the first production build (f7657d9) shipped that way.

## Latency dashboard

**API latency (p50 / p90 / p95 / p99)**: https://keva-ayurveda.sentry.io/dashboard/11233093/

Built from the `spans` dataset (`is_transaction:true span.op:http.server`, project `api`):
percentile tiles and failure rate; percentiles over time; throughput; the slowest endpoints by p95 (route pattern,
with p50/p90/p95/p99 and count); endpoints by total server time; the slowest database queries; outbound calls from
the API; and the time shoppers and staff wait on API calls, per page (storefront and admin `http.client` spans).

Percentiles are computed from sampled traces. With low traffic keep the API's `SENTRY_TRACES_SAMPLE_RATE` high
(`1` is fine for a few thousand requests a day; the free plan includes 5M spans a month) and lower it as traffic
grows. Sentry's **Insights > Backend** page shows the same per-endpoint p50/p95 without any setup.

## Verifying a setup

1. Set the DSN, start the app, throw an error through it (a route or button that throws; not a standalone script).
2. `sentry issue list keva-ayurveda/<project> --period 1h` (Sentry CLI, `curl -fsSL https://cli.sentry.dev/install | bash`).
3. Open the issue and check the frames point at source files, not minified bundles.

The four test issues from the first setup (25 Dec 2026) are resolved; the temporary throwing routes were removed.

## Adding Sentry to a new client

1. Create the client's own Sentry org and three projects: `sentry project create <org>/storefront:javascript-nextjs`,
   `<org>/api:node-fastify`, `<org>/admin:javascript-react`.
2. Put the DSNs in the hosts' environment (table above) and an org auth token (`sentry token create`) on Vercel.
3. Create the dashboard from the JSON used for Keva: `sentry api organizations/<org>/dashboards/ -X POST --input dashboard.json`
   (the payload is in this file's history: 13 `spans` widgets keyed on `project:api`).

## Not done yet (and why)

- **Cron monitors** for the API's jobs (`apps/api/src/jobs`): the free plan includes one monitor; pick the job that
  matters most (payment reconciliation) and wrap its `work` in `Sentry.withMonitor` when it is worth a monitor.
- **Profiling** (`@sentry/profiling-node`): a native module; not added until the Docker image is checked with it.
- **Alerts**: Sentry's default "new issue" alert emails the org owner. Add a Slack or WhatsApp route when the team has one.
- **Engine port**: this wiring lives in Keva's repo; the API and admin parts belong in the commerce engine
  (behind the same env variables) so every client gets it on the next merge.
