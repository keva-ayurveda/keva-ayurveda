# Blog (Keva-owned)

The blog is built in this repo, not in the commerce engine. Part of it lives inside engine folders
(`apps/api`, `apps/admin`, `packages/*`), which are otherwise read-only here. This file lists
exactly what the blog adds there, so the hooks can be re-applied after an engine merge conflict.

Plan: `docs/plans/2026-12-05-blog-migration.md`. API shapes: `docs/plans/blog-contract.md`.
Files to delete once the site is live: `docs/remove-after-launch.md`.

## Blog-only files (never conflict with the engine)

| Area | Files |
|---|---|
| Database | `packages/db/src/schema-blog.ts`, `packages/db/migrations/0011_blog.sql` (+ `meta/0011_snapshot.json`), `packages/db/sql/04_blog.sql` |
| API | `apps/api/src/routes/blog.ts`, `apps/api/src/lib/blog.ts`, `apps/api/src/blog.test.ts` |
| Admin | `apps/admin/src/pages/blog/*`, `apps/admin/src/components/blog/*`, `apps/admin/src/lib/blog-api.ts`, `apps/admin/src/lib/blog-upload.ts` |
| Storefront kit | `packages/storefront-kit/src/blog.ts`, `packages/storefront-kit/src/blog-html.ts` |
| Storefront | `apps/storefront/src/app/blog/*`, `src/app/category/*`, `src/app/tag/*`, `src/app/api/revalidate/route.ts`, `src/app/sitemap.ts`, `src/app/robots.ts`, `src/proxy.ts`, `src/lib/blog*.ts`, `src/lib/redirects.ts`, `src/components/blog/*`, `src/content/redirects.json` |
| Tools | `tooling/wordpress-import/` (import), `tooling/seo-checks/` (redirect and parity checks) |

## Hook lines in engine files (re-apply these after a conflict)

| File | Hook |
|---|---|
| `packages/db/src/schema.ts` | last line: `export * from './schema-blog';` |
| `packages/db/package.json` | `exports`: `"./html": "./src/woocommerce/html.ts"` |
| `packages/db/src/woocommerce/html.ts` | `sanitizeHtml(input, { anchors: true })`: optional second argument (`SanitizeOptions`, `ANCHOR_TAGS`, `ANCHOR_ID`) that keeps safe `id`s and turns `<section>` into `<div>`. Off by default, so products are unchanged. Used by `apps/api/src/lib/blog.ts` and the importer. |
| `packages/db/src/apply-sql.ts` | `'04_blog.sql'` at the end of `FILES` |
| `packages/db/migrations/meta/_journal.json` | entry idx 11, tag `0011_blog`, `when` kept at its original 1796503993762 so databases that already ran it as `0005_blog` skip it. If the engine adds its own `0011_*`, renumber the blog migration after it. |
| `apps/api/src/index.ts` | `import { blogRoutes } from './routes/blog';` and `await app.register(blogRoutes);` |
| `apps/api/src/lib/storefront-cache.ts` | `BLOG_PREFIX` / `BLOG_TAG` constants; `BLOG_PREFIX` in `PURGING_PREFIXES`; `purge(app, tag)` sends the `blog` tag for blog writes |
| `apps/admin/src/App.tsx` | `import { blogRoutes } from './pages/blog/routes';` and `{blogRoutes((page) => <Protected>{page}</Protected>)}` |
| `apps/admin/src/components/RichTextEditor.tsx` | `export` added to `function Btn` and `function Toolbar` (reused by `components/blog/BlogBodyEditor.tsx`) |
| `apps/admin/package.json` | `@tiptap/extension-table`, `-table-row`, `-table-cell`, `-table-header`, `-heading` (`^2`) |
| `apps/admin/src/components/Layout.tsx` | `Newspaper` icon import and `{ to: '/blog', label: 'Blog', icon: Newspaper }` in the nav |
| `packages/storefront-kit/src/api.ts` | `import { createBlogApi } from './blog';` and `blog: createBlogApi(request)` |
| `packages/storefront-kit/src/index.ts` | `export * from './blog';` and `export * from './blog-html';` |
| `pnpm-workspace.yaml` | `- "tooling/*"` |

## Writing a post body

`apps/admin/src/components/blog/BlogBodyEditor.tsx` has two modes. **Visual** is the shared toolbar plus
tables, a small heading and figures. **HTML** is a plain text box: what is typed is what is sent. A post
whose HTML the visual editor cannot hold (for example a table `<caption>`) opens in HTML, so opening and
saving never drops content. In both modes the API cleans the body on save (`sanitizeHtml` in
`packages/db/src/woocommerce/html.ts`): scripts, inline styles and class names go; the storefront styles
plain tags itself (`apps/storefront/src/components/blog/post-body.tsx`).

## Running it

```bash
# 1. Create the tables and access rules (writes to the database in .env)
pnpm db:migrate && pnpm db:sql

# 2. Import from WordPress: dry run, read out/wordpress-import/summary.md, then apply
pnpm --filter @keva/wordpress-import import:wordpress --url https://www.kevaayurveda.com --no-db
pnpm --filter @keva/wordpress-import import:wordpress --from-file ./out/wordpress-import/source.json --apply

# 3. Before launch, against staging
pnpm --filter @keva/seo-checks check:parity --new https://<staging>
pnpm --filter @keva/seo-checks check:redirects --base https://<staging>
```

Publishing refreshes the storefront at once when `APP_BASE_URL` and `REVALIDATE_SECRET` are set on
the API and `REVALIDATE_SECRET` on the storefront. Without them, changes appear within 10 minutes.
