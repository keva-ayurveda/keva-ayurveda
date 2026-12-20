import type { ActivityType } from './activity';
import { can, type Permission, type StaffAccess } from './permissions';
import type { AdminTabId } from '@store/core';

/**
 * Which activity-feed items and ⌘K search sections a member may see, by tab
 * (docs/staff-access.md). Pure, so it is tested without a database.
 */

/** Each feed type, in feed order, with the tab and permission its detail page needs. */
const FEED_ACCESS: readonly { type: ActivityType; tab: AdminTabId; permission: Permission }[] = [
  { type: 'order_placed', tab: 'orders', permission: 'order.read' },
  { type: 'order_cancelled', tab: 'orders', permission: 'order.read' },
  { type: 'return_requested', tab: 'returns', permission: 'return.read' },
  { type: 'review_submitted', tab: 'reviews', permission: 'review.read' },
  { type: 'customer_signup', tab: 'customers', permission: 'customer.read' },
  { type: 'newsletter_signup', tab: 'customers', permission: 'customer.read' },
  { type: 'message_failed', tab: 'orders', permission: 'order.read' },
  { type: 'appointment_requested', tab: 'appointments', permission: 'appointment.read' },
];

const hasTab = (staff: StaffAccess, tab: AdminTabId, permission: Permission) =>
  can(staff, permission) && (staff.role === 'owner' || staff.tabs == null || staff.tabs.includes(tab));

export function activityTypesFor(staff: StaffAccess): ActivityType[] {
  return FEED_ACCESS.filter((f) => hasTab(staff, f.tab, f.permission)).map((f) => f.type);
}

/**
 * The types to build the feed from: the requested ones narrowed to what the member may see, or all
 * of those when nothing was requested. `buildActivityFeed` reads an empty list as "every type", so
 * a caller must check for [] and answer an empty feed itself.
 */
export function feedTypes(allowed: readonly ActivityType[], requested: readonly ActivityType[] | undefined): ActivityType[] {
  if (!requested?.length) return [...allowed];
  return allowed.filter((t) => requested.includes(t));
}

export interface SearchSections {
  products: boolean;
  collections: boolean;
  orders: boolean;
  customers: boolean;
}

export function searchSectionsFor(staff: StaffAccess): SearchSections {
  return {
    products: hasTab(staff, 'products', 'catalog.read'),
    collections: hasTab(staff, 'collections', 'catalog.read'),
    orders: hasTab(staff, 'orders', 'order.read'),
    customers: hasTab(staff, 'customers', 'customer.read'),
  };
}
