import type { FastifyInstance } from 'fastify';

/**
 * Reports: sales, conversion and stock-value dashboard (ADM-07) (agent C).
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 */
export async function reportAdminRoutes(_app: FastifyInstance) {}
