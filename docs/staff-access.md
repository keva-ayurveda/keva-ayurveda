# Staff access: roles and tabs

Two settings per team member, both on the admin's Staff page and both changed only by an owner:

- **Role** (`staff_members.role`): what they may do. owner, manager, staff. The permission map is
  `apps/api/src/lib/permissions.ts`.
- **Tabs** (`staff_members.tabs`): which admin areas they may open. `null` means every tab (the
  default, and every member created before tabs existed); `[]` means none, only their own account.
  Owners always have every tab. The list of tabs is `ADMIN_TABS` in `packages/core/src/admin-tabs.ts`.

An action is allowed only when the role allows it **and** the permission belongs to one of the
member's tabs (`PERMISSION_TABS` in `permissions.ts`). The same rule covers the admin app, the MCP
connector, the ⌘K search, the notification feed, and direct Supabase reads (`public.staff_can(tab)`
in `packages/db/sql`).

## Rollout order

Apply migration `0011_staff_tabs` (and re-run `pnpm --filter @store/db sql`) **before** deploying an
API that includes tab access. The API reads `staff_members.tabs` on every admin request, so an API
running against a database without the column fails every admin call.

The admin app can go out before or after the API: an API without tab access sends no `tabs`, and
the admin then shows every tab and leaves the decision to the API.

## One tab never opens another's routes

A permission listed under two tabs opens **every** route that declares it to both. So when one
screen needs a slice of another area (the recall dialog's orders, the product editor's "new
collection", a return's refund, inventory's own settings), that route gets its own permission
(`inventory.recall`, `collection.create`, `return.refund`, `inventory.settings`) rather than
sharing the other area's.

## Client tabs

A client repo adds its own tabs and quick-pick templates in the client-module blocks at the end of
`ADMIN_TABS` and `TAB_TEMPLATES`, gives its permissions a tab in `PERMISSION_TABS`, and points its
RLS policies at `staff_can('<tab>')`.
