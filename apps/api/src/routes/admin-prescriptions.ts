import type { FastifyInstance } from 'fastify';

/**
 * Prescriptions: review queue for rx_required products (COM-09) (agent D).
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 */
export async function prescriptionAdminRoutes(_app: FastifyInstance) {}
