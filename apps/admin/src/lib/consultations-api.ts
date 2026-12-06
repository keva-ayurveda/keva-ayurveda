/**
 * Consultations (website chat leads): the Admin API types from docs/plans/2026-12-06-chatbot.md
 * and the TanStack Query hooks the Consultations page uses.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

// ---------- contract types ----------

export type ConsultationStatus = 'new' | 'contacted' | 'booked' | 'closed';
export type ConsultationEnquiryType = 'consultation' | 'treatment' | 'general_enquiry';

export const CONSULTATION_STATUSES: ConsultationStatus[] = ['new', 'contacted', 'booked', 'closed'];

export const CONSULTATION_STATUS_LABELS: Record<ConsultationStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  booked: 'Booked',
  closed: 'Closed',
};

export const ENQUIRY_TYPE_LABELS: Record<ConsultationEnquiryType, string> = {
  consultation: 'Consultation',
  treatment: 'Treatment',
  general_enquiry: 'General enquiry',
};

/** The longest staff note the API accepts. */
export const STAFF_NOTE_MAX = 1000;
/** The longest search text the API accepts. */
export const CONSULTATION_SEARCH_MAX = 80;

export interface Consultation {
  id: string;
  /** `KC-` + 6 characters, shown to the visitor at the end of the chat. */
  reference: string;
  enquiryType: ConsultationEnquiryType;
  branch: string;
  /** `YYYY-MM-DD`. */
  preferredDate: string;
  name: string;
  /** `+91XXXXXXXXXX`. */
  phone: string;
  email: string | null;
  source: string;
  /** Storefront path the chat was opened on. */
  pagePath: string | null;
  status: ConsultationStatus;
  staffNote: string | null;
  /** Staff member who last changed it. */
  handledBy: string | null;
  handledByName: string | null;
  handledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultationList {
  items: Consultation[];
  total: number;
  page: number;
  pageSize: number;
  /** Per status, for the tabs. Ignores the status filter but respects the search. */
  counts: Record<ConsultationStatus, number>;
}

export interface ConsultationListParams {
  status: ConsultationStatus | '';
  q: string;
  page: number;
  pageSize: number;
}

/** At least one of the two. `staffNote: null` clears the note. */
export interface ConsultationPatch {
  status?: ConsultationStatus;
  staffNote?: string | null;
}

// ---------- queries ----------

/** How often the open list asks for new requests. */
export const CONSULTATION_POLL_MS = 30_000;

const ROOT = ['consultations'] as const;
export const consultationKeys = {
  all: ROOT,
  list: (p: ConsultationListParams) => [...ROOT, 'list', p] as const,
};

/**
 * One page of requests, newest first. Polls while the tab is in front; the page asked for last
 * stays on screen while the next one (or the next poll) loads.
 */
export function useConsultations(p: ConsultationListParams) {
  const params = new URLSearchParams();
  if (p.status) params.set('status', p.status);
  if (p.q) params.set('q', p.q);
  params.set('page', String(p.page));
  params.set('pageSize', String(p.pageSize));
  return useQuery({
    queryKey: consultationKeys.list(p),
    queryFn: () => api.get<ConsultationList>(`/v1/admin/consultations?${params.toString()}`),
    placeholderData: keepPreviousData,
    refetchInterval: CONSULTATION_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

type ListSnapshot = [readonly unknown[], ConsultationList | undefined][];

/**
 * Change a request's status, its staff note, or both. The change shows at once in every cached
 * list and is put back if the API refuses it.
 */
export function useUpdateConsultation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ConsultationPatch }) =>
      api.patch<Consultation>(`/v1/admin/consultations/${encodeURIComponent(id)}`, patch),
    onMutate: async ({ id, patch }) => {
      // A poll landing mid-save would otherwise overwrite the optimistic row with the old one.
      await qc.cancelQueries({ queryKey: ROOT });
      const previous: ListSnapshot = qc.getQueriesData<ConsultationList>({ queryKey: ROOT });
      qc.setQueriesData<ConsultationList>({ queryKey: ROOT }, (list) => {
        const old = list?.items.find((c) => c.id === id);
        if (!list || !old) return list;
        const next = { ...old, ...patch };
        const counts = { ...list.counts };
        if (next.status !== old.status) {
          counts[old.status] = Math.max(0, counts[old.status] - 1);
          counts[next.status] += 1;
        }
        return { ...list, counts, items: list.items.map((c) => (c.id === id ? next : c)) };
      });
      return { previous };
    },
    onError: (_err, _vars, ctx) => {
      for (const [key, data] of ctx?.previous ?? []) qc.setQueryData(key, data);
    },
    onSuccess: (saved) => {
      qc.setQueriesData<ConsultationList>({ queryKey: ROOT }, (list) =>
        list ? { ...list, items: list.items.map((c) => (c.id === saved.id ? saved : c)) } : list,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ROOT });
    },
  });
}

// ---------- errors ----------

/** A thrown API error (`"<status>: <body>"`, see lib/api.ts) as a sentence for the screen. */
export function consultationErrorMessage(e: unknown): string {
  if (e instanceof TypeError) return 'Could not reach the server. Check the connection and try again.';
  const text = e instanceof Error ? e.message : String(e);
  const m = /^(\d{3}):\s*([\s\S]*)$/.exec(text);
  if (!m) return 'Something went wrong. Try again.';
  const status = Number(m[1]);
  if (status === 401) return 'Your session has ended. Sign in again.';
  if (status === 403) return 'You do not have access to consultation requests.';
  if (status === 404) return 'This request no longer exists. Refresh the list.';
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'The server could not do that just now. Try again.';
  try {
    const body = JSON.parse(m[2] ?? '') as { error?: unknown };
    if (typeof body.error === 'string' && body.error) return body.error;
  } catch {
    // Not JSON: fall through to the generic line.
  }
  return 'That change was not accepted. Check it and try again.';
}
