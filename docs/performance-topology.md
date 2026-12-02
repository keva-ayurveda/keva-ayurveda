# Where the storefront's latency actually comes from

Measured 2026-08-12 against production, from a fibre connection in India.

## The finding

Every catalogue page took **350–490 ms to first byte**, on every request, and `x-vercel-cache`
was `MISS` every time. Two independent causes, neither of them the frontend:

```
customer (India) → Vercel edge bom1 (Mumbai) → function iad1 (Virginia) → Supabase (Seoul) → back
```

**1. The serverless function ran in Virginia.** `x-vercel-id: bom1::iad1::…` — the request
reached the Mumbai PoP and was then executed in `iad1`, Vercel's default region, because the
storefront had no `vercel.json`. Nothing this application talks to is in North America.

**2. The database is in Seoul.** Not India, and not Singapore where the API is.
`db.<ref>.supabase.co` resolves to `2406:da12:5ca:b700::/…`, which AWS publishes under
`2406:da12::/36` = **ap-northeast-2**. Confirm it yourself:

```sh
host db.<project-ref>.supabase.co
curl -s https://ip-ranges.amazonaws.com/ip-ranges.json | python3 -c "
import json,sys,ipaddress
ip=ipaddress.ip_address('PASTE_THE_AAAA_HERE')
for p in json.load(sys.stdin)['ipv6_prefixes']:
    if ip in ipaddress.ip_network(p['ipv6_prefix']): print(p['region'], p['ipv6_prefix'])"
```

Do **not** infer the region from `cf-ray` on a `*.supabase.co` request. Supabase's REST
gateway is behind Cloudflare, so `cf-ray` reports the Cloudflare PoP nearest *you* — it said
`MAA` (Chennai) from India, which reads exactly like an India-hosted database and is not one.
That mistake was made and corrected during this investigation.

iad1↔Seoul is ~185 ms RTT. A single query, on a page that could not be cached, from the wrong
continent, is the entire 400 ms.

## What was changed

`apps/storefront/vercel.json` pins the function to `bom1` (Mumbai).

`bom1` rather than `icn1` (next to the database) or `sin1` (next to the API): the catalogue is
now CDN-cached, so a warm request never reaches a function at all. What the region has to be
good at is the traffic that is *always* uncacheable — `/cart`, `/checkout`, `/account`,
`/search` — and that traffic is bound by the customer leg, not the database leg. `bom1` puts
compute ~15 ms from the customer instead of ~230 ms.

Region selection is a Pro-plan feature. On Hobby the project stays in `iad1` and this file
does nothing, which on its own is a reason to be on Pro.

## What has NOT been changed, and is the largest remaining win

**The Supabase project is still in Seoul.** Pinning compute to Mumbai removed the
India→Virginia detour, but every cache miss and every revalidation still pays Mumbai↔Seoul
(~130 ms) per query. Migrating the project to `ap-south-1` would take that to single digits
and is the last structural latency in the system.

It is a real migration — new project, dump and restore, re-point every `SUPABASE_URL` /
`NEXT_PUBLIC_SUPABASE_URL` / `DATABASE_URL`, re-issue keys, and re-register the auth SMS hook
— so it is deliberately not bundled with a performance change set. It should be scheduled on
its own.

## Baseline to measure against

Captured before the change set, so regressions are visible:

| Metric | Before |
|---|---|
| TTFB, `/` (fibre, India) | 350–490 ms |
| `x-vercel-cache`, catalogue | `MISS`, always |
| `cache-control`, catalogue | `private, no-cache, no-store` |
| Initial JS, `/` (brotli q11, excl. `noModule` polyfills) | 223 kB |
| Largest single chunk | 80 kB — posthog-js |
| LCP hero, 1200w AVIF | 104 kB |
| `cache-control`, `/_next/image` | `max-age=0, must-revalidate` |

Re-measure with:

```sh
curl -s -o /dev/null -w "ttfb=%{time_starttransfer}s\n" https://caribouelk.com/
curl -sI https://caribouelk.com/ | grep -iE 'cache-control|x-vercel-cache|x-vercel-id'
```

`x-vercel-id` should read `bom1::bom1::…` once the region change is live. If the second field
is still `iad1`, the plan does not permit region selection and nothing here took effect.
