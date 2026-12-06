# Files to remove after launch

These files were needed to move the WordPress blog to the new site. The running site does not use
them. Delete them in one clean-up commit once the condition in the "When" column is met; they stay
in git history if they are ever needed again.

Release checklist step: WL-Y14 (Website Go-Live Checklist, section Y).

## Remove

| Path | What it is | When to delete |
|---|---|---|
| `tooling/wordpress-import/` | Imports posts, categories, tags and images from WordPress and writes the redirect file | After the site is live and the final import has run (WL-Y08) |
| `tooling/seo-checks/` | Compares each post with WordPress and follows every old URL | A few weeks after launch, once the old WordPress site is off and Search Console shows the old URLs have moved |
| `docs/plans/2026-12-05-blog-migration.md` | The blog migration plan | After the site is live |
| `docs/plans/blog-contract.md` | API and database shapes agreed for the build | After the site is live |
| `- "tooling/*"` in `pnpm-workspace.yaml` | Workspace entry for the two tools | Together with the two tool folders |
| This file | | Last, in the same commit |

## After deleting

1. Run `pnpm install`, so `pnpm-lock.yaml` drops the tools' packages (`sharp` and others).
2. In `BLOG.md`, remove the "Tools" row, the `pnpm-workspace.yaml` hook row, and steps 2 and 3 under
   "Running it" (they call the deleted tools).
3. Run `pnpm check`.
4. Delete the local output folder `out/` (git-ignored: `out/wordpress-import/`, `out/seo-checks/`).

## Keep

| Path | Why |
|---|---|
| `apps/storefront/src/content/redirects.json` | The site reads it on every request to send old WordPress URLs to the new ones. Deleting it breaks every old link. |
| `apps/storefront/src/lib/redirects.ts`, `apps/storefront/src/proxy.ts` | The code that serves those redirects |
| `BLOG.md` | Lists what the blog adds inside the shared engine files; needed at every engine merge |
| `docs/design-system.md` | Keeps later UI work consistent |
