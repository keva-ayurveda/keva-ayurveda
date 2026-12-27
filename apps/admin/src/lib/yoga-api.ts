/**
 * Yoga (client module, see YOGA.md): types for the Admin API in apps/api/src/routes/admin-yoga.ts
 * and the TanStack Query hooks the yoga screens use. Every mutation invalidates every yoga query,
 * so a saved course or a resent enrolment is right everywhere without each page knowing.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { paiseFromRupees } from '@store/core';
import { api } from './api';

// ---------- types ----------

export type CourseStatus = 'live' | 'coming_soon' | 'hidden';
export type EnrolmentStatus = 'pending' | 'active' | 'cancelled';
export type PaymentStatus = 'created' | 'captured' | 'failed';
export type AurevaStatus = 'none' | 'pending' | 'enrolled' | 'already_enrolled' | 'failed';

export interface YogaCategory {
  id: string;
  slug: string;
  name: string;
  position: number;
}

export interface YogaCourseRow {
  id: string;
  slug: string;
  title: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  categoryId: string;
  status: CourseStatus;
  position: number;
  /** Paise, one-time price; null until priced. */
  price: number | null;
  aurevaCourseId: string | null;
  createdAt: string;
  updatedAt: string;
  categoryName: string;
  /** Paid, not cancelled enrolments. */
  paidCount: number;
}

export interface YogaCourseDetail extends Omit<YogaCourseRow, 'categoryName'> {
  category: { id: string; slug: string; name: string } | null;
}

/** What PATCH and POST return: the course row. */
export type CourseRowOnly = Omit<YogaCourseRow, 'categoryName' | 'paidCount'>;

export interface CourseInput {
  slug: string;
  title: string;
  categoryId: string;
  subtitle: string | null;
  description: string | null;
  keywords: string | null;
  lengthDays: number | null;
  status: CourseStatus;
  position: number;
  price: number | null;
  aurevaCourseId: string | null;
}

/** One row of the payments list: a payment with its enrolment and the Aureva outcome. */
export interface YogaPaymentRow {
  paymentId: string;
  enrolmentId: string;
  paidAt: string | null;
  createdAt: string;
  /** Paise. */
  amount: number;
  currency: string;
  paymentStatus: PaymentStatus;
  providerPaymentId: string | null;
  providerOrderId: string | null;
  courseTitle: string;
  courseSlug: string;
  patientName: string | null;
  patientEmail: string | null;
  patientPhone: string | null;
  enrolmentStatus: EnrolmentStatus;
  aurevaStatus: AurevaStatus;
  aurevaCourseStatus: string | null;
  aurevaError: string | null;
  aurevaAttempts: number;
  aurevaLastAttemptAt: string | null;
  /** Months of access this payment bought. */
  months: number;
  /** When Aureva accepted this payment; null until then. */
  aurevaSentAt: string | null;
  /** When the patient's access ends (the enrolment's, after its newest payment). */
  endsAt: string | null;
  /** False when Aureva could not email the login link. */
  aurevaEmailSent: boolean | null;
  /** Result of asking Aureva to end access after a cancel; see `removalText`. */
  aurevaRemoval: string | null;
}

/** What resend, cancel and remove return (the enrolment as staff see it afterwards). */
export interface YogaEnrolmentView {
  id: string;
  status: EnrolmentStatus;
  endedReason: string | null;
  patientName: string | null;
  patientEmail: string | null;
  patientPhone: string | null;
  aurevaStatus: AurevaStatus;
  aurevaCourseStatus: string | null;
  aurevaError: string | null;
  aurevaAttempts: number;
  aurevaLastAttemptAt: string | null;
  endsAt: string | null;
  aurevaEmailSent: boolean | null;
  aurevaRemoval: string | null;
}

export type PaymentFilters = {
  q: string;
  courseId: string;
  status: string;
  aureva: string;
};

// ---------- helpers ----------

/** Paise from a rupee string, never a float; null when it is not a valid amount. */
export function rupeesToPaise(text: string): number | null {
  return paiseFromRupees(text);
}

/** Rupees for an input box: whole numbers stay whole, else two decimals. */
export function paiseToRupees(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}

export const rupees = (paise: number) =>
  `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export interface YogaError {
  status: number | null;
  code: string | null;
  message: string;
  /** Per-field messages from a validation error, keyed by the API's path (e.g. `price`). */
  issues: { path: string; message: string }[];
}

const CODE_TEXT: Record<string, string> = {
  not_sellable: 'A live course needs a price and an Aureva course ID. Set both, or choose Coming soon or Hidden.',
  not_cancelled: 'Access can only be removed for a cancelled enrolment. Mark it cancelled first.',
  not_active: 'This payment is no longer active (it may already be cancelled), so this cannot be done.',
  busy: 'Another attempt to send this to Aureva ran a moment ago. Try again in a minute.',
  yoga_delivery_unavailable: 'Sending to Aureva is not set up on the server (Aureva address and key). Nothing was changed.',
  slug_locked: 'This course is live, so its address (slug) cannot change. Set it to hidden or coming soon first.',
  has_enrolments:
    'People have enrolled in this course, so it cannot be deleted (their payment records point to it). Set it to Hidden to take it off the site.',
  slug_taken: 'Another course already uses this slug. Choose a different one.',
  unknown_category: 'That category does not exist. Pick one from the list.',
  not_found: 'This item was not found. It may have been removed.',
  'not found': 'This item was not found. It may have been removed.',
};

/** Reads lib/api.ts's `Error("<status>: <body>")` into plain sentences. */
export function yogaError(e: unknown): YogaError {
  const raw = e instanceof Error ? e.message : String(e);
  const m = /^(\d{3}):\s*([\s\S]*)$/.exec(raw);
  const status = m ? Number(m[1]) : null;
  const body = m ? m[2]! : raw;
  let code: string | null = null;
  const issues: { path: string; message: string }[] = [];
  try {
    const o = JSON.parse(body) as { error?: unknown; details?: unknown };
    if (typeof o.error === 'string') code = o.error;
    const d = o.details as
      | { fieldErrors?: Record<string, string[] | undefined>; formErrors?: string[] }
      | undefined;
    for (const [path, msgs] of Object.entries(d?.fieldErrors ?? {})) {
      for (const message of msgs ?? []) issues.push({ path, message });
    }
    for (const message of d?.formErrors ?? []) issues.push({ path: '', message });
  } catch {
    // not JSON
  }
  let message: string;
  if (code && CODE_TEXT[code]) message = CODE_TEXT[code]!;
  else if (code === 'invalid')
    message = issues.length
      ? issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)).join('; ')
      : 'Some values were not accepted. Check the form and try again.';
  else if (status === 403) message = 'You do not have permission to do this.';
  else if (status === 404) message = CODE_TEXT.not_found!;
  else if (status === 503) message = 'The service is not available right now. Try again shortly.';
  else message = code ?? (body || raw);
  return { status, code, message, issues };
}

function query(params: Record<string, string | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ---------- query keys ----------

const ROOT = ['yoga'] as const;
export const yogaKeys = {
  all: ROOT,
  categories: [...ROOT, 'categories'] as const,
  courses: [...ROOT, 'courses'] as const,
  course: (id: string) => [...ROOT, 'course', id] as const,
  payments: (p: PaymentFilters) => [...ROOT, 'payments', p] as const,
};

// ---------- reads ----------

export function useYogaCategories() {
  return useQuery({
    queryKey: yogaKeys.categories,
    queryFn: async () => (await api.get<{ categories: YogaCategory[] }>('/v1/admin/yoga/categories')).categories,
  });
}

export function useYogaCourses() {
  return useQuery({
    queryKey: yogaKeys.courses,
    queryFn: () => api.get<YogaCourseRow[]>('/v1/admin/yoga/courses'),
  });
}

export function useYogaCourse(id: string | undefined) {
  return useQuery({
    queryKey: yogaKeys.course(id ?? ''),
    queryFn: () => api.get<YogaCourseDetail>(`/v1/admin/yoga/courses/${id}`),
    enabled: !!id,
  });
}

export function useYogaPayments(p: PaymentFilters) {
  return useQuery({
    queryKey: yogaKeys.payments(p),
    queryFn: () => api.get<YogaPaymentRow[]>(`/v1/admin/yoga/payments${query(p)}`),
    placeholderData: keepPreviousData,
  });
}

// ---------- writes ----------

function useInvalidating<TVars, TData>(fn: (v: TVars) => Promise<TData>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: yogaKeys.all }),
  });
}

export const useCreateYogaCourse = () =>
  useInvalidating((input: CourseInput) => api.post<{ id: string }>('/v1/admin/yoga/courses', input));

export const useUpdateYogaCourse = () =>
  useInvalidating(({ id, input }: { id: string; input: Partial<CourseInput> }) =>
    api.patch<CourseRowOnly>(`/v1/admin/yoga/courses/${id}`, input),
  );

export const useDeleteYogaCourse = () =>
  useInvalidating((id: string) => api.del<void>(`/v1/admin/yoga/courses/${id}`));

export const useResendToAureva = () =>
  useInvalidating(({ id, body }: { id: string; body: { name?: string; email?: string; phone?: string } }) =>
    api.post<YogaEnrolmentView>(`/v1/admin/yoga/enrolments/${id}/aureva/resend`, body),
  );

export const useRemoveAurevaAccess = () =>
  useInvalidating((id: string) => api.post<YogaEnrolmentView>(`/v1/admin/yoga/enrolments/${id}/aureva/remove`, {}));

export const useCancelYogaEnrolment = () =>
  useInvalidating(({ id, reason }: { id: string; reason: string }) =>
    api.post<YogaEnrolmentView>(`/v1/admin/yoga/enrolments/${id}/cancel`, { reason }),
  );
