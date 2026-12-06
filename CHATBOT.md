# Website chat and Consultations (Keva-owned)

The website chat and the admin Consultations list are built in this repo, not in the commerce engine.
Part of it lives inside engine folders (`apps/api`, `apps/admin`, `packages/*`), which are otherwise
read-only here. This file lists exactly what the feature adds there, so the hooks can be re-applied
after an engine merge conflict.

Plan and API shapes: `docs/plans/2026-12-06-chatbot.md`.

## Feature-only files (never conflict with the engine)

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-consultations.ts`, `packages/db/migrations/0006_consultations.sql` (+ `meta/0006_snapshot.json`), `packages/db/sql/05_consultations.sql` |
| API | `apps/api/src/routes/consultations.ts`, `apps/api/src/lib/consultations.ts`, `apps/api/src/consultations.test.ts` |
| Admin | `apps/admin/src/pages/consultations/*`, `apps/admin/src/lib/consultations-api.ts` |
| Storefront kit | `packages/storefront-kit/src/consultations.ts`, `packages/storefront-kit/src/features.ts` |
| Storefront | `apps/storefront/src/content/chatbot.ts`, `src/components/chat/*`, `src/lib/chatbot.ts`, `src/lib/chatbot.test.ts`, `src/lib/features.ts`, `src/lib/panel-events.ts` |

## Hook lines in engine files (re-apply these after a conflict)

| File | Hook |
|---|---|
| `packages/db/src/schema.ts` | last line: `export * from './schema-consultations';` |
| `packages/db/src/apply-sql.ts` | `'05_consultations.sql'` at the end of `FILES` |
| `packages/db/migrations/meta/_journal.json` | entry idx 6, tag `0006_consultations`. If the engine adds its own `0006_*`, renumber this one after it. |
| `packages/core/src/feature-flags.ts` | `consultation_chat` entry in `FEATURE_FLAGS` (label "Website chat", off by default) |
| `apps/api/src/lib/permissions.ts` | `'consultation.read': ALL` and `'consultation.update': ALL` at the end of `PERMISSIONS` |
| `apps/api/src/permissions.test.ts` | `'consultation.read'`, `'consultation.update'` in `STAFF_ALLOWED` |
| `apps/api/src/feature-flags.test.ts` | the two full-flag expectations include `consultation_chat: false` |
| `apps/api/src/index.ts` | `import { consultationRoutes } from './routes/consultations';` and `await app.register(consultationRoutes);` after the blog registration |
| `apps/api/src/lib/activity.ts` | `import { isFeatureEnabled } from './feature-flags';`, `'consultation_requested'` in `ActivityType`, the `consultationRequests` query block and its `push(...)` loop |
| `apps/api/src/routes/admin.ts` | `'consultation_requested'` at the end of `ACTIVITY_TYPES` |
| `apps/admin/src/App.tsx` | `import { consultationRoutes } from './pages/consultations/routes';` and `{consultationRoutes((page) => <Protected>{page}</Protected>)}` |
| `apps/admin/src/components/Layout.tsx` | `CalendarCheck` icon import and `{ to: '/consultations', label: 'Consultations', icon: CalendarCheck }` in the Orders group of `NAV` |
| `apps/admin/src/lib/api.ts` | `'consultation_requested'` in `ActivityType` |
| `apps/admin/src/components/NotificationRow.tsx` | `consultation_requested` entry in `TYPE_META` |
| `apps/admin/src/pages/Notifications.tsx` | `CalendarCheck` import and the Consultations entry in `FILTERS` |
| `packages/storefront-kit/src/api.ts` | imports of `createConsultationsApi` and `createFeaturesApi`; `consultations:` and `features:` in what `createStoreApi` returns |
| `packages/storefront-kit/src/index.ts` | `export * from './consultations';` and `export * from './features';` |

## Editing the chat

Everything the chat says, the branch list and the thank-you buttons are in
`apps/storefront/src/content/chatbot.ts`. A branch name may use letters, digits, spaces and
`- , . / & ( )`, 2 to 80 characters; the API refuses anything else.

## Turning it on

```bash
# 1. Create the table and its access rules (writes to the database in .env)
pnpm db:migrate && pnpm db:sql

# 2. After changing packages/storefront-kit, so the storefront picks up the new files
pnpm install
```

Then in the admin: Settings → Features → **Website chat**. While it is off, the floating chat button
opens WhatsApp as before, the API answers 404 to new requests, and the bell shows no consultation
items.

## Tests

`pnpm check` runs the API tests (`apps/api/src/consultations.test.ts`). The storefront has no `test`
script, so its chat tests run by hand, as the blog's do:

```bash
apps/api/node_modules/.bin/tsx --test apps/storefront/src/lib/*.test.ts
```
