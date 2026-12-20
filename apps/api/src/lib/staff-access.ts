import { z } from 'zod';
import { ADMIN_TABS, isAdminTabId, type AdminTabId } from '@store/core';

/** Body field on POST/PATCH /v1/admin/staff: a tab id list, null for every tab, or left out. */
export const tabsInput = z.array(z.string().max(64)).max(64).nullable().optional();

export type TabsCheck =
  | { ok: true; tabs: AdminTabId[] | null | undefined }
  | { ok: false; error: 'unknown_tab'; tab: string }
  | { ok: false; error: 'owner_cannot_be_restricted' };

/**
 * Validate a tab change against the role the member will have after the request.
 * - Unknown ids are refused (the read side ignores them; the write side never stores them).
 * - Owners always have every tab, so a list for an owner is refused, and promoting someone to
 *   owner clears theirs.
 * - The stored list is de-duplicated and in sidebar order, so audit diffs compare cleanly.
 * `tabs: undefined` means "not part of this request".
 */
export function checkTabsChange(input: {
  role: string;
  tabs: readonly string[] | null | undefined;
  /** True when this request turns a non-owner into an owner. */
  promoting?: boolean;
}): TabsCheck {
  const { role, tabs } = input;
  if (tabs) {
    const unknown = tabs.find((t) => !isAdminTabId(t));
    if (unknown !== undefined) return { ok: false, error: 'unknown_tab', tab: unknown };
    if (role === 'owner') return { ok: false, error: 'owner_cannot_be_restricted' };
    const wanted = new Set(tabs);
    return { ok: true, tabs: ADMIN_TABS.map((t) => t.id).filter((id) => wanted.has(id)) };
  }
  if (input.promoting) return { ok: true, tabs: null };
  return { ok: true, tabs };
}
