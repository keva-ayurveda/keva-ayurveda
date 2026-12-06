import type { FastifyRequest } from 'fastify';
import type { StaffContext } from './auth';
import type { Permission } from './permissions';

/**
 * Helpers shared by every /v1/admin route module. Route modules are registered inside
 * adminRoutes (routes/admin.ts), so they inherit its hooks: staff sign-in with MFA, the
 * per-route permission check, uuid validation of `:id` / `…Id` params, and the boot-time
 * refusal of any route without a declared permission.
 */

/** Route options declaring the one permission a route needs — see lib/permissions.ts. */
export const perm = (permission: Permission) => ({ config: { permission } });

/** The signed-in staff member, set by requireStaff before any admin handler runs. */
export function staffOf(req: FastifyRequest): StaffContext {
  return (req as FastifyRequest & { staff?: StaffContext }).staff!;
}
