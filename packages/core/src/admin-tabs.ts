/**
 * Admin tabs — the areas of the admin a store owner can switch on or off per team member.
 *
 * The API enforces with it (each permission belongs to tabs, see apps/api/src/lib/permissions.ts)
 * and the admin displays with it (sidebar, route guard, the Staff page's access editor), so both
 * read this one list. Ids describe admin areas, never a store type.
 *
 * Order is sidebar order; `group` is the sidebar group (overview, catalogue, selling, customers,
 * store). A client repo appends its own tabs in the client-module block at the end.
 */
export const ADMIN_TABS = [
  { id: 'dashboard', label: 'Dashboard', path: '/dashboard', group: 0 },
  { id: 'products', label: 'Products', path: '/', group: 1 },
  { id: 'collections', label: 'Collections', path: '/collections', group: 1 },
  { id: 'inventory', label: 'Inventory', path: '/inventory', group: 1 },
  { id: 'orders', label: 'Orders', path: '/orders', group: 2 },
  { id: 'returns', label: 'Returns', path: '/returns', group: 2 },
  { id: 'appointments', label: 'Appointments', path: '/appointments', group: 2 },
  { id: 'prescriptions', label: 'Prescriptions', path: '/prescriptions', group: 2 },
  { id: 'customers', label: 'Customers', path: '/customers', group: 3 },
  { id: 'reviews', label: 'Reviews', path: '/reviews', group: 3 },
  { id: 'discounts', label: 'Discounts', path: '/discounts', group: 3 },
  { id: 'content', label: 'Content', path: '/content', group: 4 },
  { id: 'staff', label: 'Staff', path: '/staff', group: 4 },
  { id: 'settings', label: 'Settings', path: '/settings', group: 4 },
  // ---- client module: a client repo adds its own tabs below this line ----
  { id: 'blog', label: 'Blog', path: '/blog', group: 4 },
  // yoga (client module, see YOGA.md)
  { id: 'yoga', label: 'Yoga', path: '/yoga', group: 4 },
] as const satisfies readonly { id: string; label: string; path: string; group: 0 | 1 | 2 | 3 | 4 }[];

export type AdminTab = (typeof ADMIN_TABS)[number];
export type AdminTabId = AdminTab['id'];

const TAB_IDS: ReadonlySet<string> = new Set(ADMIN_TABS.map((t) => t.id));

export function isAdminTabId(value: unknown): value is AdminTabId {
  return typeof value === 'string' && TAB_IDS.has(value);
}

/** Quick picks on the Staff page: a role plus a tab list. Empty in the engine; clients add theirs. */
export interface TabTemplate {
  id: string;
  label: string;
  role: 'manager' | 'staff';
  tabs: readonly AdminTabId[];
}

export const TAB_TEMPLATES: readonly TabTemplate[] = [
  // ---- client module: a client repo adds its templates below this line ----
  // Keva's outside content team: the whole blog (write, publish, delete any post), nothing else.
  { id: 'blog-team', label: 'Blog team', role: 'manager', tabs: ['blog'] },
];
