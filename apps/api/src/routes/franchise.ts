import type { FastifyInstance } from 'fastify';
import { db, schema } from '@store/db';
import { isFeatureEnabled } from '../lib/feature-flags';
import { franchiseRow, parseFranchiseApplication } from '../lib/franchise';

/**
 * Franchise application form (client module, see FRANCHISE.md).
 *
 * POST /v1/franchise-applications  { name, dateOfBirth, education, occupation, phone, email, addressLine1,
 *                                    addressLine2?, city, state, country, pinCode, heardFrom?, businessBackground?,
 *                                    turnover?, investmentCapacity?, reason?, dedicatedPerson?, consent, website }
 *   → { ok: true } and nothing else, so the endpoint reveals nothing about stored applications. A 400 carries
 *   `fields` naming what to fix. `website` is a honeypot: when filled the request gets the same answer and
 *   nothing is saved.
 *
 * Behind the `appointments` feature flag, the same switch as the website booking form: while it is off the
 * endpoint answers 404 { error: 'not_found' } and the form hands the applicant to WhatsApp instead.
 * Applications are only ever read back through the admin (routes/admin-franchise.ts).
 */
export async function franchiseRoutes(app: FastifyInstance) {
  // 5/min per IP, as the booking form: a person applies once.
  app.post('/v1/franchise-applications', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    if (!db) return reply.code(503).send({ error: 'database not configured' });
    if (!(await isFeatureEnabled('appointments'))) return reply.code(404).send({ error: 'not_found' });
    const parsed = parseFranchiseApplication(req.body);
    if (parsed.kind === 'honeypot') return { ok: true };
    if (parsed.kind === 'invalid') return reply.code(400).send({ error: 'invalid', fields: parsed.fields });
    await db.insert(schema.franchiseApplications).values(franchiseRow(parsed.data));
    return { ok: true };
  });
}
