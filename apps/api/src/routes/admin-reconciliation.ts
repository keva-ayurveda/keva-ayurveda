import type { FastifyInstance } from 'fastify';

/**
 * Payment reconciliation report: gateway vs database differences per day (BRF-06) — agent E.
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 */
export async function reconciliationAdminRoutes(_app: FastifyInstance) {}
