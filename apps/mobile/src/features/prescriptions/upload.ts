import type { ApiError } from '@store/storefront-kit';
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { api, type CustomerPrescription } from '../../lib/api';
import { isPrescriptionType, PRESCRIPTION_MAX_BYTES, resizeTarget, uploadErrorMessage, type PrescriptionType } from './upload-rules';

/** A file the shopper picked: a camera or library photo, or a document. */
export interface PickedFile {
  uri: string;
  mimeType: string | null;
  name?: string | null;
  width?: number;
  height?: number;
  size?: number | null;
}

export class UploadError extends Error {
  constructor(readonly code: string) {
    super(uploadErrorMessage(code));
  }
}

/** Photos are re-encoded to JPEG (this also turns HEIC into something the API accepts) and shrunk. */
async function preparePhoto(file: PickedFile): Promise<{ uri: string; mimeType: PrescriptionType }> {
  const ctx = ImageManipulator.manipulate(file.uri);
  const target = resizeTarget(file.width ?? 0, file.height ?? 0);
  if (target) ctx.resize(target);
  const image = await ctx.renderAsync();
  const saved = await image.saveAsync({ compress: 0.8, format: SaveFormat.JPEG });
  return { uri: saved.uri, mimeType: 'image/jpeg' };
}

/**
 * Upload a prescription: ask the API for a one-time signed URL, PUT the bytes straight to Storage,
 * then register the file. Three calls, so the file never passes through the API server.
 */
export async function uploadPrescription(file: PickedFile, bearer: string): Promise<CustomerPrescription> {
  const isPdf = file.mimeType === 'application/pdf';
  const ready = isPdf ? { uri: file.uri, mimeType: 'application/pdf' as const } : await preparePhoto(file);
  if (!isPrescriptionType(ready.mimeType)) throw new UploadError('file_type_mismatch');

  const local = new File(ready.uri);
  const size = local.size ?? file.size ?? 0;
  if (size > PRESCRIPTION_MAX_BYTES) throw new UploadError('file_too_large');

  try {
    const slot = await api.request<{ path: string; signedUrl: string }>('/v1/prescriptions/upload-url', {
      bearer,
      body: { contentType: ready.mimeType, sizeBytes: size || undefined },
    });
    const put = await fetch(slot.signedUrl, {
      method: 'PUT',
      headers: { 'content-type': ready.mimeType, 'x-upsert': 'false' },
      body: await local.arrayBuffer(),
    });
    if (!put.ok) throw new UploadError(put.status === 413 ? 'file_too_large' : 'storage_unavailable');
    return await api.request<CustomerPrescription>('/v1/prescriptions', { bearer, body: { path: slot.path } });
  } catch (err) {
    if (err instanceof UploadError) throw err;
    const e = err as Partial<ApiError>;
    throw new UploadError(typeof e?.body?.error === 'string' ? e.body.error : e?.status ? `http_${e.status}` : 'network_error');
  }
}
