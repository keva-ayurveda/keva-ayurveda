# Per-person tab access — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The store owner switches each admin tab on or off per team member; the API, MCP path, feed, search and RLS enforce it; the admin shows only allowed tabs.

**Architecture:** A tab registry in `@store/core`; a nullable `staff_members.tabs text[]`; every permission in `apps/api/src/lib/permissions.ts` lists the tabs it belongs to, and `can()` checks role **and** tab. `/v1/admin/me` returns the effective tab list, which the admin uses for the sidebar and a route guard. RLS gets `staff_can(tab)`.

**Tech Stack:** Fastify + drizzle (apps/api), Vite React + react-router + TanStack Query (apps/admin), Postgres/Supabase RLS (packages/db/sql), node:test via tsx.

**Spec:** `docs/superpowers/specs/2026-12-20-staff-tab-access-design.md`

## Global Constraints

- Engine knows no client: no Keva names, no blog/yoga tabs in the engine (Keva adds them in Task 8).
- `@store/core` imports no other internal package. Browser code never imports `@store/db` / `@store/config`.
- `tabs` null = all tabs (every existing row, the default). Owners ignore it. `[]` = no tabs (own account only). Unknown ids refused on write, ignored on read.
- Not a feature flag; default behaviour for existing members must be unchanged.
- Commits: `type(scope): description`, author The Coder House <thecoderhouse@gmail.com>, no AI attribution.
- `pnpm check` (typecheck, lint, test, boundaries) must pass before the PR.

## Review Focus

1. **API deployed before the migration.** drizzle `select()` names every column, so `requireStaff` would 500 on every admin call if `tabs` is missing. Expected: the migration ships in the same PR and the rollout note says "migrate first". (Task 2 adds the note to the PR body and `docs/`.)
2. **Empty intersection in the feed.** `buildActivityFeed` treats an empty `types` list as "all types". A blog-only member asking for the feed must get no items and `unread: 0`, never everything. (Task 4 test.)
3. **Owner edits.** PATCH with `tabs` on an owner, or POST `role: 'owner'` with `tabs`, must be refused with 400, and an owner's own tabs stay null. (Task 5 test.)
4. **Feature flags for a restricted member.** The sidebar reads `GET /v1/admin/feature-flags` (today `settings.read`). A member without Settings must still get flags, so the route moves to `self.use` (flags are already public via RLS and `/v1/features`). (Task 3 test.)
5. **Deep link to a hidden tab, including detail pages** (`/orders/123` for a blog-only member): the no-access page, never a broken page or an API 403 toast. (Task 7 manual check.)

---

### Task 1: Tab registry in core

**Files:**
- Create: `packages/core/src/admin-tabs.ts`
- Modify: `packages/core/src/index.ts` (add `export * from './admin-tabs';`)
- Test: `apps/api/src/admin-tabs.test.ts`

**Interfaces:**
- Produces:
  - `ADMIN_TABS: readonly AdminTab[]` where `AdminTab = { id: string; label: string; path: string; group: 0|1|2|3|4 }`, in sidebar order: dashboard `/dashboard` (0); products `/` , collections `/collections`, inventory `/inventory` (1); orders `/orders`, returns `/returns`, appointments `/appointments`, prescriptions `/prescriptions` (2); customers `/customers`, reviews `/reviews`, discounts `/discounts` (3); content `/content`, staff `/staff`, settings `/settings` (4).
  - `type AdminTabId = (typeof ADMIN_TABS)[number]['id']` — keep the array `as const` so ids are a union.
  - `isAdminTabId(v: unknown): v is AdminTabId`
  - `TAB_TEMPLATES: readonly { id: string; label: string; role: 'manager' | 'staff'; tabs: readonly AdminTabId[] }[]` — empty in the engine.

- [ ] **Step 1: Write the failing test** `ADMIN_TABS ids are unique, paths unique, every group 0–4 used` and `isAdminTabId accepts 'orders', refuses 'blog' and 42`.
- [ ] **Step 2: Run** `pnpm --filter @store/api exec tsx --test src/admin-tabs.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `packages/core/src/admin-tabs.ts` with a header comment: client repos append their own tabs here (client-module block at the end).
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(core): admin tab registry`.

### Task 2: `staff_members.tabs` column + migration 0011

**Files:**
- Modify: `packages/db/src/schema.ts` (staffMembers: `tabs: text('tabs').array()` with a doc comment: null = all tabs)
- Create: `packages/db/migrations/0011_staff_tabs.sql` + meta (via `pnpm --filter @store/db generate`; rename the generated file to `0011_staff_tabs` and its journal tag)
- Modify: `docs/store-operations.md` or the nearest staff/access doc: one paragraph on tab access and "apply migration before deploying the API".

- [ ] **Step 1:** Add the column; run `pnpm --filter @store/db generate`. Expected: one migration containing exactly `ALTER TABLE "staff_members" ADD COLUMN "tabs" text[];` — no other statements (if drizzle emits drift, stop and inspect).
- [ ] **Step 2:** `pnpm --filter @store/db typecheck` → clean.
- [ ] **Step 3: Commit** `feat(db): staff_members.tabs for per-person tab access`.

### Task 3: Permission → tabs, tab-aware `can`

**Files:**
- Modify: `apps/api/src/lib/permissions.ts`, `apps/api/src/lib/auth.ts` (StaffContext gains `tabs: string[] | null`; requireStaff fills it from the row; requirePermission calls `can(staff, permission)`), `apps/api/src/lib/audit.ts` only if it reads role in a way that breaks, `apps/api/src/routes/admin-features.ts` (`settings.read` → `self.use`)
- Test: `apps/api/src/permissions.test.ts` (extend)

**Interfaces:**
- Consumes: `ADMIN_TABS`, `AdminTabId`, `isAdminTabId` (Task 1).
- Produces:
  - `PERMISSION_TABS: Record<Permission, readonly AdminTabId[]>` — `self.use: []` means tab-free.
  - `TAB_PAGE_PERMISSION: Record<AdminTabId, Permission>` — the permission a tab's landing page needs: dashboard `report.read`, products/collections `catalog.read`, inventory `inventory.read`, orders `order.read`, returns `return.read`, appointments `appointment.read`, prescriptions `prescription.read`, customers `customer.read`, reviews `review.read`, discounts `discount.read`, content `content.read`, staff `staff.read`, settings `settings.manage` (keeps today's managers-only Settings entry).
  - `interface StaffAccess { role: string | null | undefined; tabs: readonly string[] | null | undefined }`
  - `can(staff: StaffAccess, permission: Permission): boolean` — role allows **and** (role is owner, or tabs null/undefined, or `PERMISSION_TABS[permission]` is empty, or it intersects tabs).
  - `effectiveTabs(staff: StaffAccess): AdminTabId[]` — tabs in `ADMIN_TABS` order where `can(staff, TAB_PAGE_PERMISSION[tab])`.
  - `cleanTabs(raw: readonly string[] | null): AdminTabId[] | null` — drops unknown ids (read side).

Starting map (verify each cross-screen entry with `grep -rn "/v1/admin/<route>" apps/admin/src` — list a tab only where that screen calls the route):

| Permission | Tabs |
|---|---|
| catalog.read | products, collections, inventory, discounts, orders, reviews |
| product.* | products |
| collection.* | collections |
| customer.read | customers |
| order.read | orders, inventory, dashboard |
| order.ship/deliver/notify/unship/cancel | orders |
| order.refund | orders, returns |
| return.* | returns |
| discount.* | discounts |
| content.* | content |
| review.* | reviews |
| settings.read | settings, inventory, prescriptions, products |
| settings.manage | settings |
| settings.payment | settings, products, prescriptions |
| staff.*, audit.read | staff (audit.read also wherever an audit trail is shown — grep) |
| inventory.*, location.manage | inventory |
| report.read | dashboard |
| prescription.* | prescriptions |
| appointment.* | appointments |

- [ ] **Step 1: Write failing tests:**
  - `every permission has a tab list and every listed tab exists` (iterate `PERMISSIONS`, `isAdminTabId`).
  - `can: manager with tabs ['content'] may content.publish, may not order.refund`.
  - `can: owner with tabs [] may order.refund` (owner ignores tabs).
  - `can: null tabs behaves exactly as before` — for every role × permission, `can({role, tabs:null}, p) === PERMISSIONS[p].includes(role)`.
  - `can: self.use allowed with tabs []`.
  - `effectiveTabs: staff role with null tabs excludes dashboard, prescriptions, staff, settings` and `manager with ['orders'] → ['orders']`.
  - `cleanTabs(['orders','nope']) → ['orders']`, `cleanTabs(null) → null`.
  - `GET /v1/admin/feature-flags declares self.use` (via collectAdminRoutes).
- [ ] **Step 2: Run** `pnpm --filter @store/api exec tsx --test src/permissions.test.ts` → FAIL.
- [ ] **Step 3: Implement** the exports above; update the existing `can(role, …)` callers (only `auth.ts`) and any existing test that calls `can(role, p)`.
- [ ] **Step 4: Run** the file → PASS; then `pnpm --filter @store/api typecheck` → clean.
- [ ] **Step 5: Commit** `feat(api): permissions belong to admin tabs; can() checks role and tab`.

### Task 4: `/me` tabs, search and feed filtered by tab

**Files:**
- Modify: `apps/api/src/routes/admin.ts` (`/v1/admin/me`, `/v1/admin/search`, `/v1/admin/notifications`), `apps/api/src/lib/activity.ts`
- Test: `apps/api/src/permissions.test.ts` (route permission), `apps/api/src/notifications.test.ts` (pure helper)

**Interfaces:**
- Consumes: `can`, `effectiveTabs` (Task 3); `staffOf(req)` now has `tabs`.
- Produces:
  - `/v1/admin/me` adds `tabs: AdminTabId[]` (effective list).
  - `/v1/admin/search` declares `self.use`; each section runs only when allowed: products `can(staff,'catalog.read')` and tab products; collections → collections; orders → `order.read` and tab orders; customers → `customer.read` and tab customers. Skipped sections return `[]`.
  - `activityTypesFor(staff: StaffAccess): ActivityType[]` in `activity.ts`: order_placed, order_cancelled, message_failed → orders (`order.read`); return_requested → returns; review_submitted → reviews; customer_signup, newsletter_signup → customers; appointment_requested → appointments.
  - The feed route passes `requested ∩ activityTypesFor(staff)` (or the allowed list when nothing requested). **When the allowed list is empty, return `{ items: [], unread: 0, seenAt }` without calling `buildActivityFeed`.**

- [ ] **Step 1: Write failing tests:** `activityTypesFor manager ['content'] → []`; `activityTypesFor null tabs → all 8`; `activityTypesFor staff ['orders','reviews'] → order_placed, order_cancelled, message_failed, review_submitted`; `GET /v1/admin/search declares self.use`.
- [ ] **Step 2: Run** both files → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS; typecheck clean.
- [ ] **Step 5: Commit** `feat(api): /me returns tabs; search and activity feed follow tab access`.

### Task 5: Staff API accepts tabs

**Files:**
- Modify: `apps/api/src/routes/admin.ts` (staff GET/POST/PATCH)
- Create: `apps/api/src/lib/staff-access.ts` (pure validation so it can be tested without a DB)
- Test: `apps/api/src/staff-access.test.ts`

**Interfaces:**
- Produces:
  - `tabsInput = z.array(z.string()).max(64).nullable().optional()` refined with `isAdminTabId` → 400 `{ error: 'unknown_tab', tab }`.
  - `checkTabsChange(input: { targetRole: string; nextRole?: string; tabs?: string[] | null }): { ok: true; tabs: AdminTabId[] | null | undefined } | { ok: false; error: string }` — refuses `'owner_cannot_be_restricted'` when the resulting role is owner and `tabs` is a non-null array; de-duplicates and orders tabs as `ADMIN_TABS`; when a member is promoted to owner, returns `tabs: null`.
  - GET `/v1/admin/staff` rows include `tabs` (raw, cleaned with `cleanTabs`).
  - POST and PATCH accept `tabs`; audit `changes.before/after` include `tabs`; PATCH audit action `staff.tabs_change` when only tabs changed.

- [ ] **Step 1: Write failing tests:** unknown tab refused; owner + `['orders']` refused; owner + null ok; manager + `['content','orders','content']` → `['orders','content']`; manager→owner promotion returns `tabs: null`; staff + `[]` ok (own account only).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** and wire into the routes. **Step 4: Run** → PASS; typecheck.
- [ ] **Step 5: Commit** `feat(api): owner sets each member's tabs; changes are audited`.

### Task 6: RLS `staff_can`

**Files:**
- Modify: `packages/db/sql/00_functions.sql`, `01_rls.sql`, `02_storage.sql`

**Interfaces:**
- Produces:
  - `public.staff_can(tab text) returns boolean` — security definer, stable: active staff and (`role = 'owner'` or `tabs is null` or `tab = any(tabs)`).
  - `public.staff_can_any(tabs_wanted text[]) returns boolean` — same, `tabs && tabs_wanted`.
- Policy mapping (replace `public.is_staff()` in each):
  - products, variants, product_media, product_metafields, collections, collection_products, inventory_levels → `staff_can_any('{products,collections,inventory,discounts,orders,reviews}')`
  - profiles, addresses, wishlist_items, newsletter_subscribers → `staff_can('customers')`
  - product_reviews → `staff_can('reviews')`
  - orders, order_items, payments, refunds, notification_log → `staff_can('orders')`
  - discounts → `staff_can('discounts')`; pages, content_blocks → `staff_can('content')`
  - settings, shipping_rates → `staff_can('settings')`; audit_log → `staff_can('staff')`
  - return_requests, return_items → `staff_can('returns')`
  - storage invoices/labels → `staff_can('orders')`; product-media **delete** → `staff_can_any('{products,collections,content}')`
  - Unchanged: `is_staff()` for admin_notification_reads (own rows), brand bucket, product-media insert/update.

- [ ] **Step 1:** Edit the SQL. `grep -n "is_staff()" packages/db/sql/*.sql` afterwards must show only the function, admin_notification_reads, brand, and product-media insert/update.
- [ ] **Step 2:** Syntax check: if a local Postgres/Supabase is available, `pnpm --filter @store/db sql` against it; otherwise run each `create function` through `psql --set ON_ERROR_STOP=1` on a scratch DB if present. If neither is available, note it in the PR as "SQL not executed locally".
- [ ] **Step 3: Commit** `feat(db): RLS staff reads follow tab access (staff_can)`.

### Task 7: Admin sidebar, route guard, Staff access editor

**Files:**
- Modify: `apps/admin/src/lib/auth.tsx` (store `tabs: AdminTabId[] | null` from `/me` next to `role`), `apps/admin/src/components/Layout.tsx`, `apps/admin/src/App.tsx`, `apps/admin/src/pages/Staff.tsx`, `apps/admin/src/components/GlobalSearch.tsx`, `apps/admin/src/admin.css` (only if new classes)
- Create: `apps/admin/src/pages/NoAccess.tsx`

**Interfaces:**
- Consumes: `ADMIN_TABS`, `TAB_TEMPLATES`, `AdminTabId` (Task 1); `/me.tabs` (Task 4); staff API `tabs` (Task 5).
- Produces:
  - `NavEntry.tab: AdminTabId` replaces `managers`; children inherit the parent's tab (Reconciliation → dashboard; inventory children → inventory). `visible(e) = tabs.includes(e.tab) && flagsOk`.
  - `<Protected tab="orders">` — while `tabs` is null (loading) render the BootSplash-free shell; once loaded, a missing tab renders `<NoAccess />`. Routes without a tab: `/notifications`.
  - `/` renders Products when allowed, else `<Navigate to={firstTab.path} replace />`; with no tabs at all, NoAccess.
  - NoAccess copy: heading "You don't have access to this page." body "Ask the store owner if you need it." link "Go to {first tab label}" (omit the link if no tabs).
  - GlobalSearch renders only when `tabs` includes any of products, collections, orders, customers.
  - Staff page: table column "Access" with chips (`All tabs` when null or owner; `No tabs` when []); owner-only "Edit access" opens a panel with role select + checklist grouped by `group`, quick picks "All tabs" (sets null) and each `TAB_TEMPLATES` entry; the invite form gets the same checklist (default All tabs). Save calls PATCH with `{ role, tabs }`. Hide the editor for owners' rows' tabs (show "Owners always have every tab").

- [ ] **Step 1:** Implement auth + Layout + App guard + NoAccess; `pnpm --filter @store/admin typecheck` and lint clean.
- [ ] **Step 2:** Implement Staff page access editor + GlobalSearch condition; typecheck + lint clean.
- [ ] **Step 3: Manual check** (Task 9 runs it in Keva against a real DB): blog-only manager sees only their tabs; `/orders/123` shows NoAccess; owner sees everything and can edit access; no 403 toasts on load.
- [ ] **Step 4: Commit** `feat(admin): sidebar, route guard and staff access editor follow tab access`.

### Task 8: Engine PR

- [ ] **Step 1:** `pnpm check` in the worktree → all green.
- [ ] **Step 2:** `gh auth status` shows thecoderhouse-group active; push `feature/staff-tab-access` to the engine remote; open a PR with: summary, migration-first rollout note (Review Focus 1), what was verified, "SQL not executed locally" if so.

### Task 9: Keva merge (Keva repo, new branch `feature/staff-tab-access` from main)

**Files (Keva):** `packages/core/src/admin-tabs.ts` (client-module block: `blog` `/blog` group 4, `yoga` path as Keva's admin uses, group 4; `TAB_TEMPLATES` "Blog team" `{ role: 'manager', tabs: ['blog'] }`), `apps/api/src/lib/permissions.ts` (`blog.read` ALL, `blog.publish` MANAGERS, `blog.delete` MANAGERS → tab blog; Keva's yoga permissions → tab yoga; `TAB_PAGE_PERMISSION.blog = 'blog.read'`), `apps/api/src/routes/blog.ts` (`content.*` → `blog.*`), yoga routes, Keva admin nav entries (`tab: 'blog'`, `tab: 'yoga'`), Keva `04_blog.sql` / `05_yoga.sql` (`is_staff()` → `staff_can('blog')` / `staff_can('yoga')`; blog media delete included in the product-media delete list), migration `0015` via `pnpm db:generate` after keeping Keva's migrations folder (`git checkout --ours packages/db/migrations`).

- [ ] **Step 1:** `git fetch engine && git merge engine/feature/staff-tab-access` (or engine/main once merged); resolve migrations with `--ours`; `pnpm db:generate` → `0015_*.sql` with only the `tabs` column.
- [ ] **Step 2:** Add the Keva pieces above; extend `permissions.test.ts` with `manager with ['blog'] may blog.delete, may not order.read` and `blog.* belong to tab blog`.
- [ ] **Step 3:** `pnpm check` → green.
- [ ] **Step 4:** **Ask the user** before applying `0015` and the SQL files to Keva's Supabase. After yes: apply, then run the manual check from Task 7 with a test blog-team member.
- [ ] **Step 5:** Commit, push to origin (Keva), open a PR.
