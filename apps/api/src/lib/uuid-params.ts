import type { FastifyReply, FastifyRequest } from 'fastify';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * For a plugin whose path parameters named `id` or `…Id` are uuid primary keys. Rejecting
 * anything else up front turns a malformed id into a 400 instead of a Postgres cast error (500)
 * and keeps arbitrary strings out of queries and audit rows. A new non-uuid parameter must use a
 * name other than `id` that does not end in `Id`.
 */
export async function requireUuidParams(req: FastifyRequest, reply: FastifyReply) {
  const params = (req.params ?? {}) as Record<string, unknown>;
  for (const [name, value] of Object.entries(params)) {
    if (!/(^id|Id)$/.test(name)) continue;
    if (typeof value !== 'string' || !UUID_RE.test(value)) {
      return reply.code(400).send({ error: 'invalid', field: name });
    }
  }
}
