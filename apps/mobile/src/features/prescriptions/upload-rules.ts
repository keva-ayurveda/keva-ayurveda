/**
 * Pure rules for prescription uploads, kept free of React Native so they run under `tsx --test`.
 * They mirror the API (apps/api/src/lib/prescriptions.ts): types, the 10 MB cap and error codes.
 */

export const PRESCRIPTION_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const;
export type PrescriptionType = (typeof PRESCRIPTION_TYPES)[number];
export const PRESCRIPTION_MAX_BYTES = 10 * 1024 * 1024;
/** Phone photos are 4000 px and up; 2000 px on the long edge is plenty for a pharmacist to read. */
export const PHOTO_MAX_EDGE = 2000;

export function isPrescriptionType(mime: string | null | undefined): mime is PrescriptionType {
  return !!mime && (PRESCRIPTION_TYPES as readonly string[]).includes(mime);
}

/** The resize to ask for, or null when the photo is already small enough. Keeps the aspect ratio. */
export function resizeTarget(width: number, height: number, maxEdge = PHOTO_MAX_EDGE): { width: number } | { height: number } | null {
  if (!width || !height || Math.max(width, height) <= maxEdge) return null;
  return width >= height ? { width: maxEdge } : { height: maxEdge };
}

/** Shopper-facing copy for an upload failure, from the API's error code. */
export function uploadErrorMessage(code: string | null | undefined): string {
  switch (code) {
    case 'file_too_large':
      return 'That file is over 10 MB. Please take a photo instead, or upload a smaller PDF.';
    case 'file_type_mismatch':
    case 'invalid':
      return 'We can only accept a photo (JPG, PNG, WebP) or a PDF.';
    case 'prescriptions_disabled':
      return 'Prescription uploads are switched off right now. Please contact us on WhatsApp.';
    case 'storage_unavailable':
      return 'We couldn’t store your file just now. Please try again in a minute.';
    case 'network_error':
      return 'We couldn’t connect. Please check your internet connection and try again.';
    default:
      return 'Something went wrong while uploading. Please try again.';
  }
}

export function prescriptionStatusLabel(status: string, usable: boolean): { label: string; tone: 'success' | 'warning' | 'danger' | 'neutral' } {
  if (status === 'approved') return usable ? { label: 'Approved', tone: 'success' } : { label: 'Expired', tone: 'neutral' };
  if (status === 'pending') return { label: 'Under review', tone: 'warning' };
  if (status === 'rejected') return { label: 'Not accepted', tone: 'danger' };
  return { label: status.replace(/_/g, ' '), tone: 'neutral' };
}
