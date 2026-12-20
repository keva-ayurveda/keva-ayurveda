# Per-person tab access in the admin — design

Date: 2026-12-20, updated 2026-12-21 · Status: approved in conversation (on/off per tab; blog team creates and
publishes, cannot delete) · First client: Keva Ayurveda

## Intent

The store owner wants to hand one admin tab to a team, starting with Keva handing **Blog** to an outside
content team, without giving them orders, customers, money or settings. The owner decides, person by
person, which tabs each team member can open, and can see at a glance who has access to what.

Today access is decided only by role (owner / manager / staff). A role is a fixed bundle across the whole
admin, so the only way to let someone publish blog posts is to make them a manager, which also gives them
refunds, cancellations, discounts, the catalogue and reports.

## Goals

- The owner switches each admin tab on or off for each team member.
- A team member sees only their tabs, lands on their first one, and gets a clear "no access" page if they
  open any other tab's address.
- The server enforces it on every request, including the MCP connector and direct database reads, not only
  the sidebar.
- The owner sees every member's access in one place, and every change is in the audit log.
- Existing team members keep exactly the access they have today until the owner edits them.

## Non-goals

- View vs edit levels per tab. The owner chose plain on/off. What someone can *do* inside a tab stays
  decided by their role (below).
- New roles, custom role names, or permission-by-permission editing.
- Approval workflows (for example a writer's post waiting for review). Decided 2026-12-21: the blog team's
  posts go live as soon as they publish them; there is no "In review" status.

## Anti-goals (a failure even if it "works")

- A tab hidden in the sidebar whose data is still readable: through its address, the API, the MCP
  connector, the ⌘K search, the notification feed, or Supabase directly with the member's own login.
- The owner locked out, or able to remove the last owner's access.
- An existing manager or staff member silently losing access on deploy.

## How it behaves

**Two settings per team member, both on the Staff page:**

- **Role**: what they can do inside the tabs they have. Unchanged meanings:
  - Manager: everything in their tabs, including money.
  - Staff: read plus day-to-day tasks such as shipping, receiving stock and calling customers back.
  - Owner: everything, always, and cannot be restricted.
- **Tabs**: which areas they can open. A checklist of every admin tab, grouped as the sidebar is. Quick
  picks: "All tabs" and, per client, named templates. Keva gets "Blog team": Blog only.

An action is allowed only when the member's role allows it **and** the action belongs to one of their
tabs. Keva's blog team is therefore Role: Manager, Tabs: Blog. They can create posts, edit them, publish them
live straight away (and take them down again), and add categories and tags. They **cannot delete** posts,
categories or tags, or merge tags: in Keva, blog deletes are owner-only. They see nothing else in the admin.
Role: Staff with Tabs: Blog would be read-only on the blog.

**What a restricted member sees:**

- The sidebar shows only their tabs, plus their own account.
- They land on their first tab. Products lives at `/`, so a blog-only member opening `/` goes to `/blog`.
- Typing another tab's address shows "You don't have access to this page. Ask the store owner." with a link
  to their first tab, never a broken page.
- The ⌘K search appears only with Orders, Products or Customers access, and its results are limited to
  those tabs.
- The notification bell shows only events from their tabs (for example no new orders for the blog team).

**What the owner sees (Staff page):**

- Every member in one table: name or email, role, active or not, and their tabs as chips ("All tabs" when
  unrestricted).
- An access editor per member (role plus tab checklist), with the same choices when inviting someone.
- Managers can view this page if they have the Staff tab, but only the owner can change access (as today:
  `staff.manage` is owner-only).
- Every change (role, tabs, active) writes an audit row: who changed whom, from what to what.

## Constraints

- **Engine first.** `apps/api`, `apps/admin`, `packages/*` are engine folders: build here, then merge into
  Keva. Keva's own tabs (Blog, Yoga) are added in Keva's copy during the merge, in
  the same "client module" style as the yoga lines already there.
- **Not a feature flag.** It is core access control, and its default (no restriction) changes nothing, so
  there is nothing to switch on.
- **Industry-neutral.** Tab ids and labels describe admin areas, not a store type.
- **Boundaries.** The tab list lives in `@store/core` (no internal deps), so the API, which enforces, and
  the admin, which displays, read the same list.

## Approaches considered

1. **Tabs on top of roles (chosen).** Keep the three roles for *what*, add a per-member tab list for
   *where*. Each permission declares which tabs it belongs to. Small schema change, every current check
   keeps working, and existing members are unaffected (no list means all tabs).
2. **Tabs replace roles.** A tab on means full control of that tab. Simpler to explain, but it drops
   "staff can ship but not refund" and changes what every current manager and staff member can do on
   deploy.
3. **Custom roles.** The owner builds named roles out of permissions. The most flexible, but far more UI and
   schema, and the owner asked for per-tab on/off, not permission editing.

## Parts of the how already decided

- **Storage:** `staff_members.tabs text[] null`. `null` means all tabs (every existing row, and the
  default). Owners ignore it. An empty array means no tabs, only their own account. Unknown ids are refused
  on write and ignored on read.
- **Tab registry:** `ADMIN_TABS` in `@store/core` holds the id, label and sidebar group of each tab. The
  engine's tabs are dashboard, products, collections, inventory, orders, returns, appointments,
  prescriptions, customers, reviews, discounts, content, staff and settings. Keva adds blog and yoga.
  (Builder's call, 2026-12-21: no consultation tab. Consultation fees stay inside Settings and follow the
  settings tab, since Keva has no separate Consultation page.)
- **Permission → tabs:** each permission in `apps/api/src/lib/permissions.ts` lists the tabs that need it.
  `self.use` needs no tab. A permission shared by several screens lists all of them; for example
  `catalog.read` lists products, collections, inventory, discounts and orders, because their pickers read
  the catalogue. `can(role, permission)` becomes `can(staff, permission)`: role allows it **and** (owner, or
  tabs is null, or tabs intersects the permission's tabs). A test asserts every permission has a tab list
  (or is explicitly tab-free) and every listed tab exists.
- **Enforcement:** `requireStaff` already loads the member row on every request, so `tabs` comes with it
  and a change applies on the member's next click. `requirePermission` (and so every admin route, the
  blog's own admin scope, and the MCP path) uses the new `can`.
- **Blog gets its own permissions** (Keva): `blog.read`, `blog.publish` and `blog.delete` on tab blog,
  replacing `content.*` in `routes/blog.ts`, so Blog and Content can be given separately.
  - `blog.read`: all roles. Lists and opens posts, categories, tags.
  - `blog.publish`: managers. Create and edit posts (draft or published, live immediately), create and edit
    categories and tags.
  - `blog.delete`: **owner only**. Delete posts, categories and tags, merge tags. This is what keeps the blog
    team to creating and publishing. Side effect: Keva's existing managers also lose blog deletes (today
    `content.delete` lets them); the owner does those. Noted to the user.
  - The blog editor hides the delete and merge buttons when `me` lacks `blog.delete`, so the team never
    meets a refused click.
- **Feed and search:** the notification feed drops activity types whose tab the member lacks (order and
  message → orders, return → returns, review → reviews, signup and newsletter → customers, appointment →
  appointments). Search returns only the sections the member's tabs allow.
- **Direct database reads.** Today every RLS "staff can read" policy uses `public.is_staff()`, which is
  true for any active staff member. A new `public.staff_can(tab text)` (active staff, and owner or tabs null
  or tab in tabs) replaces `is_staff()` in each staff-read policy, mapped to its tab: orders, payments,
  refunds and notifications → orders; profiles, addresses and newsletter → customers; and so on. The
  same goes for storage: the invoices and labels buckets → orders. `product-media` uploads stay open to
  any staff member, because blog covers, product images and content images share the bucket. Deletes there
  need products or content. `is_staff()` stays for policies about a member's own rows. Keva's own
  `04_blog.sql` and `05_yoga.sql` switch to `staff_can('blog')` and `staff_can('yoga')`.
- **`GET /v1/admin/me`** returns `tabs`, the effective list after owner and null are resolved, so the
  admin never re-derives it.
- **Staff API:** `POST /v1/admin/staff` and `PATCH /v1/admin/staff/:userId` accept `tabs` (`string[] |
  null`). The PATCH refuses to restrict an owner. Both audit the before and after.
- **Admin UI:**
  - Each sidebar entry gets a `tab` id.
  - Entries are visible when the role allows it and the tab is in `me.tabs`. This replaces the current
    `managers: true` flag, read from the same permission map.
  - Routes get a guard that renders the no-access page.
  - `/` redirects to the first allowed tab.

## Rollout

1. Engine branch `feature/staff-tab-access`, with migration `0011_staff_tabs` (column only, nullable, no
   backfill) and the RLS changes in `packages/db/sql`. Tests, then a PR to the engine.
2. Keva: merge into a Keva branch.
   - Keep Keva's `packages/db/migrations` (`--ours`): Keva already has its own 0011–0014. Then run
     `pnpm db:generate` to produce Keva's `0015` from the merged schema.
   - Add the Blog and Yoga tabs, plus the blog permissions and policies.
3. Apply the migration and SQL to Keva's Supabase, but only after the user says yes.

## Left to the builder

- The exact tab list per permission for the cross-screen ones (`settings.read` used by inventory and
  prescriptions, `order.read` used by inventory). Rule: list a tab only where that screen really calls the
  route.
- Layout of the Staff table and access editor, within the admin's existing patterns.
- The wording of the no-access page.
