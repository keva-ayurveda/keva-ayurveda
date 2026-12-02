/**
 * Custom-print design uploads (Backend §16) — "Design Your Own" sticker-on-shirt flow.
 *
 * The upload endpoint is the one unauthenticated route in this API that does real CPU work
 * (PNG decode/re-encode), so everything here is shaped around keeping the single API instance
 * responsive under concurrent uploads rather than around raw throughput:
 *  - `processingLimit` bounds how many uploads are being decoded/re-encoded at once, so a burst
 *    of large files can't starve every other request on the box.
 *  - the multipart body is read as a size-capped buffer, not accumulated without limit.
 *  - signed URLs are cached for their lifetime instead of re-minted on every cart/order read,
 *    which is both a Supabase Storage API call and the main source of per-request latency once
 *    this feature has real traffic.
 */
import crypto from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import pLimit from 'p-limit';
import { eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { supabaseAdmin } from './supabase';

const BUCKET = 'custom-designs';

/** Print quality floor: 1080px square artwork, both dimensions. */
export const MIN_DIMENSION_PX = 1080;
/** Generous for a hi-res PNG; guards memory on a small single instance under concurrent uploads. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/**
 * At most 2 concurrent decode/re-encode jobs. sharp's libvips work already runs off the Node
 * event loop, so this isn't about blocking — it's about not letting 10 simultaneous 20MB PNGs
 * all decode at once and exhaust the box's memory/CPU on a free-tier single instance.
 */
const processingLimit = pLimit(2);

export class DesignUploadError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

interface SignedUrlCacheEntry {
  url: string;
  expiresAtMs: number;
}
const signedUrlCache = new Map<string, SignedUrlCacheEntry>();

/** Mint (or reuse a cached) signed URL for a path in the private custom-designs bucket. */
export async function signDesignUrl(storagePath: string, ttlSeconds: number): Promise<string | null> {
  if (!supabaseAdmin) return null;
  const cached = signedUrlCache.get(storagePath);
  // Refresh a bit before actual expiry so a cached URL is never handed out a moment before it dies.
  const safetyMarginMs = 30_000;
  if (cached && cached.expiresAtMs - safetyMarginMs > Date.now()) return cached.url;

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, ttlSeconds);
  if (error || !data) return null;
  signedUrlCache.set(storagePath, { url: data.signedUrl, expiresAtMs: Date.now() + ttlSeconds * 1000 });
  return data.signedUrl;
}

/** Short-lived — cart/mini-cart previews during an active shopping session. */
export const CART_PREVIEW_TTL_SECONDS = 60 * 60; // 1 hour
/** Long-lived — order-confirmation email images, which sit in an inbox for weeks. */
export const EMAIL_PREVIEW_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days
/** Full admin review access to the original file. */
export const ADMIN_PREVIEW_TTL_SECONDS = 60 * 15; // 15 minutes

export interface UploadDesignInput {
  buffer: Buffer;
  originalFilename: string | undefined;
  rightsConfirmed: boolean;
}

export interface UploadDesignResult {
  id: string;
  previewUrl: string | null;
  width: number;
  height: number;
}

/** Validate, re-encode and store a customer-uploaded PNG; returns the new design_assets row. */
export async function uploadDesignAsset(input: UploadDesignInput): Promise<UploadDesignResult> {
  if (!db) throw new DesignUploadError('unavailable', 'database not configured');
  if (!supabaseAdmin) throw new DesignUploadError('unavailable', 'storage not configured');
  if (!input.rightsConfirmed) {
    throw new DesignUploadError('rights_not_confirmed', 'rights confirmation is required');
  }
  if (input.buffer.length > MAX_UPLOAD_BYTES) {
    throw new DesignUploadError('file_too_large', `file exceeds ${MAX_UPLOAD_BYTES} bytes`);
  }

  // Never trust the declared Content-Type/extension — sniff the real bytes.
  const detected = await fileTypeFromBuffer(input.buffer);
  if (detected?.mime !== 'image/png') {
    throw new DesignUploadError('invalid_format', 'file must be a PNG image');
  }

  const { buffer: pngBuffer, width, height } = await processingLimit(async () => {
    const img = sharp(input.buffer);
    const metadata = await img.metadata();
    const w = metadata.width ?? 0;
    const h = metadata.height ?? 0;
    if (w < MIN_DIMENSION_PX || h < MIN_DIMENSION_PX) {
      throw new DesignUploadError(
        'resolution_too_low',
        `image must be at least ${MIN_DIMENSION_PX}x${MIN_DIMENSION_PX}px (got ${w}x${h})`,
      );
    }
    // Re-encoding strips ancillary PNG chunks (EXIF/text metadata the original file may carry)
    // and normalizes the file we actually store and later hand to the print vendor.
    const out = await img.png().toBuffer();
    return { buffer: out, width: w, height: h };
  });

  const path = `designs/${crypto.randomUUID()}.png`;
  const { error: uploadError } = await supabaseAdmin.storage.from(BUCKET).upload(path, pngBuffer, {
    contentType: 'image/png',
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw new DesignUploadError('upload_failed', uploadError.message);

  const [row] = await db
    .insert(schema.designAssets)
    .values({
      storagePath: path,
      originalFilename: input.originalFilename?.slice(0, 255) ?? null,
      sizeBytes: pngBuffer.length,
      width,
      height,
      rightsConfirmedAt: new Date(),
    })
    .returning();
  if (!row) throw new DesignUploadError('insert_failed', 'could not save design asset');

  const previewUrl = await signDesignUrl(path, CART_PREVIEW_TTL_SECONDS);
  return { id: row.id, previewUrl, width, height };
}

export type DesignAssetRow = typeof schema.designAssets.$inferSelect;

export async function getDesignAsset(id: string): Promise<DesignAssetRow | null> {
  if (!db) return null;
  const [row] = await db.select().from(schema.designAssets).where(eq(schema.designAssets.id, id)).limit(1);
  return row ?? null;
}

export async function setDesignAssetStatus(
  id: string,
  status: 'approved' | 'rejected',
  reviewedBy: string,
): Promise<DesignAssetRow | null> {
  if (!db) return null;
  const [row] = await db
    .update(schema.designAssets)
    .set({ status, reviewedBy, reviewedAt: new Date() })
    .where(eq(schema.designAssets.id, id))
    .returning();
  return row ?? null;
}
