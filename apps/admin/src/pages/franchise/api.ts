import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';

/**
 * Franchise enquiries (client module, see FRANCHISE.md): the admin's calls for the franchise applications
 * sent from the website, kept here so the shared lib/api.ts and lib/queries.ts are not touched.
 */

export type FranchiseStatus = 'new' | 'contacted' | 'closed';

/** One application, as GET /v1/admin/franchise-applications returns it. */
export interface FranchiseApplication {
  id: string;
  status: FranchiseStatus;
  name: string;
  /** Digits with the country code, no "+": 919876543210. */
  phone: string;
  email: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
  education: string;
  occupation: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  /** The form's business questions by key; an unanswered question has no key. */
  answers: Record<string, string> | null;
  consentAt: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
}

export type FranchiseUpdate = { status?: FranchiseStatus; note?: string | null };

/** How often the open list asks for new applications. */
const POLL_MS = 30_000;

/** `status` is a comma-separated list (empty: all). `q` is the search box. The rows shown stay while a new filter loads. */
export function useFranchiseApplications(filter: { status?: string; q?: string }, enabled = true) {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.q) params.set('q', filter.q);
  const qs = params.toString();
  return useQuery({
    queryKey: ['franchise-applications', qs],
    queryFn: () => api.get<FranchiseApplication[]>(`/v1/admin/franchise-applications${qs ? `?${qs}` : ''}`),
    enabled,
    placeholderData: keepPreviousData,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });
}

export function useUpdateFranchiseApplication() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: FranchiseUpdate }) =>
      api.patch<{ application: FranchiseApplication }>(`/v1/admin/franchise-applications/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['franchise-applications'] }),
  });
}
