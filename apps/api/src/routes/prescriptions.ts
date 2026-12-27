import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { desc, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getAuthUser, requireAuth } from '../lib/auth';
import { ensureProfile } from '../lib/profiles';
import { isFeatureEnabled } from '../lib/feature-flags';
import { supabaseAdmin } from '../lib/supabase';
import { PRESCRIPTION_UPLOAD_LIMIT } from '../lib/rate-limit';
import {
  PRESCRIPTION_BUCKET,
  PRESCRIPTION_MAX_BYTES,
  PRESCRIPTION_MIME_TYPES,
  istToday,
  loadPrescriptionSettings,
  mimeTypeForOwnPath,
  newPrescriptionPath,
  orderHoldsPrescription,
  prescriptionUsable,
  toCustomerPrescription,
} from '../lib/prescriptions';

/** Per-customer limit on the two upload steps (lib/rate-limit.ts). */
const uploadLimit = { config: { rateLimit: PRESCRIPTION_UPLOAD_LIMIT } };

function userIdOf(req: FastifyRequest): string {
  return (req as FastifyRequest & { userId?: string }).userId!;
}

/** Storage errors carry the object path in their message, so only the status is ever logged. */
function storageStatus(error: unknown): string | number | null {
  const e = error as { statusCode?: string | number; status?: number } | null;
  return e?.statusCode ?? e?.status ?? null;
}

/**
 * Customer prescriptions: upload and list own (COM-09, docs/store-operations.md §4).
 *
 * Upload is two steps so the file never passes through the API: the server picks the path
 * (`<userId>/<uuid>.<ext>`) and signs an upload URL for it, the browser uploads straight to the
 * private bucket, then registers the path here. Registration only accepts a path in the caller's
 * own folder and checks the stored object's size and type before recording it.
 *
 * Health data: no handler here logs a path, status or file detail.
 */
export async function prescriptionRoutes(app: FastifyInstance) {
  app.register(async (customer) => {
    customer.addHook('preHandler', requireAuth);

    customer.post('/v1/prescriptions/upload-url', uploadLimit, async (req, reply) => {
      const body = z
        .object({
          contentType: z.enum(PRESCRIPTION_MIME_TYPES),
          sizeBytes: z.number().int().positive().optional(),
        })
        .safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
      if (body.data.sizeBytes !== undefined && body.data.sizeBytes > PRESCRIPTION_MAX_BYTES) {
        return reply.code(400).send({ error: 'file_too_large', maxBytes: PRESCRIPTION_MAX_BYTES });
      }
      const settings = await loadPrescriptionSettings();
      if (settings.mode === 'off' || !(await isFeatureEnabled('prescriptions'))) return reply.code(409).send({ error: 'prescriptions_disabled' });
      if (!supabaseAdmin) return reply.code(503).send({ error: 'storage_unavailable' });

      const path = newPrescriptionPath(userIdOf(req), body.data.contentType);
      const { data, error } = await supabaseAdmin.storage.from(PRESCRIPTION_BUCKET).createSignedUploadUrl(path);
      if (error || !data) {
        req.log.error({ status: storageStatus(error) }, 'prescription upload url failed');
        return reply.code(502).send({ error: 'storage_unavailable' });
      }
      // Good for one upload to this exact path; Storage limits its lifetime.
      return {
        path: data.path,
        signedUrl: data.signedUrl,
        token: data.token,
        maxBytes: PRESCRIPTION_MAX_BYTES,
        allowedTypes: PRESCRIPTION_MIME_TYPES,
      };
    });

    customer.post('/v1/prescriptions', uploadLimit, async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const body = z.object({ path: z.string().min(1).max(200) }).safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const userId = userIdOf(req);
      // Only a path this server could have issued to this customer: their folder, our naming.
      const expectedType = mimeTypeForOwnPath(userId, body.data.path);
      if (!expectedType) return reply.code(400).send({ error: 'invalid_path' });

      const settings = await loadPrescriptionSettings();
      if (settings.mode === 'off' || !(await isFeatureEnabled('prescriptions'))) return reply.code(409).send({ error: 'prescriptions_disabled' });
      if (!supabaseAdmin) return reply.code(503).send({ error: 'storage_unavailable' });

      const [already] = await db
        .select({ id: schema.prescriptions.id })
        .from(schema.prescriptions)
        .where(eq(schema.prescriptions.storagePath, body.data.path))
        .limit(1);
      if (already) return reply.code(409).send({ error: 'already_registered', id: already.id });

      const bucket = supabaseAdmin.storage.from(PRESCRIPTION_BUCKET);
      const { data: info, error } = await bucket.info(body.data.path);
      if (error || !info) return reply.code(400).send({ error: 'file_missing' });
      const size = info.size ?? 0;
      const type = (info.contentType ?? '').split(';')[0]!.trim().toLowerCase();
      // The bucket already refuses other types and sizes; this is the second check, and it also
      // catches a file whose declared type does not match the extension we issued.
      if (size <= 0 || size > PRESCRIPTION_MAX_BYTES || type !== expectedType) {
        await bucket.remove([body.data.path]).catch(() => undefined);
        return reply
          .code(400)
          .send({ error: size > PRESCRIPTION_MAX_BYTES ? 'file_too_large' : 'file_type_mismatch' });
      }

      // prescriptions.user_id references profiles, which a brand-new account may not have yet.
      const user = await getAuthUser(req);
      if (user) await ensureProfile(user);
      const [row] = await db
        .insert(schema.prescriptions)
        .values({ userId, storagePath: body.data.path, mimeType: expectedType, sizeBytes: size })
        .returning();
      if (!row) return reply.code(500).send({ error: 'insert_failed' });
      return reply.code(201).send({ ...toCustomerPrescription(row), usable: settings.mode === 'upload' });
    });

    /**
     * The customer's own prescriptions, newest first, and whether each can be used for a new
     * order under the store's current mode, so checkout can offer the right ones.
     */
    customer.get('/v1/prescriptions', async (req) => {
      const settings = await loadPrescriptionSettings();
      if (!db) return { mode: settings.mode, items: [] };
      const userId = userIdOf(req);
      const rows = await db
        .select({
          p: schema.prescriptions,
          orderNumber: schema.orders.orderNumber,
          orderStatus: schema.orders.status,
          orderPaymentStatus: schema.orders.paymentStatus,
          orderCartId: schema.orders.cartId,
        })
        .from(schema.prescriptions)
        .leftJoin(schema.orders, eq(schema.orders.id, schema.prescriptions.orderId))
        .where(eq(schema.prescriptions.userId, userId))
        .orderBy(desc(schema.prescriptions.createdAt))
        .limit(50);
      const today = istToday();
      return {
        mode: settings.mode,
        items: rows.map((r) => ({
          ...toCustomerPrescription(r.p),
          orderNumber: r.orderNumber ?? null,
          usable:
            settings.mode !== 'off' &&
            prescriptionUsable(r.p, {
              userId,
              mode: settings.mode,
              today,
              heldByLiveOrder: orderHoldsPrescription(
                r.orderStatus
                  ? { status: r.orderStatus, paymentStatus: r.orderPaymentStatus!, cartId: r.orderCartId }
                  : null,
              ),
            }).ok,
        })),
      };
    });
  });
}
