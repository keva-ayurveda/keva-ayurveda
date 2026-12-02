import type { FastifyInstance } from 'fastify';
import { DesignUploadError, MAX_UPLOAD_BYTES, uploadDesignAsset } from '../lib/design-assets';

/**
 * Custom-print design upload (Backend §16). The shirt-type/variant picker for the "Design Your
 * Own" page does NOT live here — the storefront reads the catalog (including
 * `customPrintEligible`) straight from Supabase via RLS, same as every other PDP/PLP read
 * (see apps/storefront/lib/catalog.ts), so it stays on the existing ISR-cached path instead of
 * adding a second, API-routed way to fetch the same product data. This file is only the one
 * thing that genuinely needs a server: validating and storing an uploaded file.
 */
export async function designAssetRoutes(app: FastifyInstance) {
  // Upload one sticker design: multipart with a `file` part (PNG) and a `rightsConfirmed` field.
  // Rate-limited far below the API's general 100/min — this is the one route doing real decode/
  // re-encode work, so it is also the one route most worth protecting from a burst of abuse.
  app.post(
    '/v1/design-assets',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      let fileBuffer: Buffer | null = null;
      let filename: string | undefined;
      let rightsConfirmed = false;
      let tooLarge = false;

      for await (const part of req.parts()) {
        if (part.type === 'file') {
          if (part.fieldname !== 'file') {
            await part.toBuffer().catch(() => {});
            continue;
          }
          filename = part.filename;
          fileBuffer = await part.toBuffer();
          if (part.file.truncated) tooLarge = true;
        } else if (part.fieldname === 'rightsConfirmed') {
          rightsConfirmed = part.value === 'true';
        }
      }

      if (tooLarge) {
        return reply.code(413).send({ error: 'file_too_large', maxBytes: MAX_UPLOAD_BYTES });
      }
      if (!fileBuffer) return reply.code(400).send({ error: 'file_required' });

      try {
        const result = await uploadDesignAsset({ buffer: fileBuffer, originalFilename: filename, rightsConfirmed });
        return reply.code(201).send(result);
      } catch (err) {
        if (err instanceof DesignUploadError) {
          const status = err.code === 'unavailable' ? 503 : 422;
          return reply.code(status).send({ error: err.code, message: err.message });
        }
        req.log.error(err);
        return reply.code(500).send({ error: 'upload_failed' });
      }
    },
  );
}
