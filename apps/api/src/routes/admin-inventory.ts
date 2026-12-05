import type { FastifyInstance } from 'fastify';

/**
 * Inventory: stock levels, receiving, adjustments, transfers, batches and expiry, movement history, locations (agent A).
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 */
export async function inventoryAdminRoutes(_app: FastifyInstance) {}
