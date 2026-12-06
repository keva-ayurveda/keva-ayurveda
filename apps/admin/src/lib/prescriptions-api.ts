/**
 * Prescription review queue and settings (docs/store-operations.md §4): types and the TanStack
 * Query hooks the Prescriptions screen uses. Files are never fetched into the admin: staff get a
 * 60-second signed link, opened in a new tab, and the server audits every one it issues.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export type PrescriptionStatus = 'pending' | 'approved' | 'rejected';
export type PrescriptionMode = 'off' | 'upload' | 'approved';

export interface PrescriptionSettings {
  mode: PrescriptionMode;
  /** Default validity of an approval, in days. */
  validityDays: number;
}

export interface AdminPrescription {
  id: string;
  status: PrescriptionStatus;
  mimeType: string;
  sizeBytes: number | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewerName: string | null;
  /** YYYY-MM-DD, last day an approval may be used for a new order. */
  validUntil: string | null;
  rejectionReason: string | null;
  customer: { id: string; name: string | null; email: string | null; phone: string | null };
  order: {
    id: string;
    orderNumber: string | null;
    status: string | null;
    paymentStatus: string | null;
    fulfillmentStatus: string | null;
  } | null;
}

export interface PrescriptionPage {
  items: AdminPrescription[];
  nextCursor: string | null;
  counts: Record<PrescriptionStatus, number>;
}

export type PrescriptionFilter = PrescriptionStatus | 'all';

const keys = {
  all: ['prescriptions'] as const,
  list: (status: PrescriptionFilter) => ['prescriptions', 'list', status] as const,
  settings: ['prescriptions', 'settings'] as const,
};

export function usePrescriptions(status: PrescriptionFilter, enabled = true) {
  return useInfiniteQuery({
    queryKey: keys.list(status),
    enabled,
    initialPageParam: '',
    queryFn: ({ pageParam }) =>
      api.get<PrescriptionPage>(
        `/v1/admin/prescriptions?status=${status}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePrescriptionSettings(enabled = true) {
  return useQuery({
    queryKey: keys.settings,
    queryFn: () => api.get<PrescriptionSettings>('/v1/admin/prescriptions/settings'),
    enabled,
  });
}

export function useSavePrescriptionSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: PrescriptionSettings) => api.put<PrescriptionSettings>('/v1/admin/prescriptions/settings', s),
    onSuccess: (saved) => qc.setQueryData(keys.settings, saved),
  });
}

export function useApprovePrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, validUntil }: { id: string; validUntil: string }) =>
      api.post(`/v1/admin/prescriptions/${id}/approve`, { validUntil }),
    // The decision moves the row between tabs and can release a held order.
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.all });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export function useRejectPrescription() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      api.post(`/v1/admin/prescriptions/${id}/reject`, { reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.all });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

/**
 * Open a prescription file in a new tab. The tab is opened before the request, while the click
 * still counts as a user gesture (a popup opened after an await is blocked), then pointed at the
 * signed link. It is cut off from this window first, so the file's origin cannot reach back.
 */
export async function openPrescriptionFile(id: string): Promise<void> {
  const tab = window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  try {
    const { url } = await api.get<{ url: string; expiresIn: number }>(`/v1/admin/prescriptions/${id}/file`);
    if (tab) tab.location.href = url;
    else window.open(url, '_blank', 'noopener,noreferrer');
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/** Today in the store time zone (IST) plus `days`, as YYYY-MM-DD for a date input. */
export function istDatePlus(days: number): string {
  const d = new Date(Date.now() + 330 * 60_000);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const MESSAGES: Record<string, string> = {
  already_approved: 'This prescription is already approved.',
  already_rejected: 'This prescription is already rejected.',
  storage_unavailable: 'The file store did not answer. Try again in a moment.',
  'not found': 'This prescription no longer exists.',
  invalid: 'Some of the values were not accepted. Check them and try again.',
  forbidden: 'Only owners and managers can review prescriptions.',
};

/** A sentence for an API error thrown by api.ts (`"<status>: <body>"`). */
export function prescriptionErrorMessage(e: unknown): string {
  if (e instanceof TypeError) return 'Could not reach the server. Check the connection and try again.';
  const m = /^(\d{3}):\s*([\s\S]*)$/.exec(e instanceof Error ? e.message : String(e));
  if (!m) return String(e);
  const status = Number(m[1]);
  let code: string | null = null;
  try {
    const body = JSON.parse(m[2] ?? '') as { error?: unknown };
    code = typeof body.error === 'string' ? body.error : null;
  } catch {
    // not JSON
  }
  if (code && MESSAGES[code]) return MESSAGES[code]!;
  if (status === 403) return MESSAGES.forbidden!;
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'The server hit an error. Try again, and report it if it keeps happening.';
  return code ?? `Request failed (${status}).`;
}
