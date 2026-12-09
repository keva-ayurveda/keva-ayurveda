/**
 * Yoga (client module, see YOGA.md): types for the Admin API in apps/api/src/routes/admin-yoga.ts
 * and the TanStack Query hooks the yoga screens use. Every mutation invalidates every yoga query,
 * so a saved lesson list or a granted window is right everywhere without each page knowing.
 */
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { api } from './api';

// ---------- types ----------

export type CourseStatus = 'live' | 'coming_soon' | 'hidden';
export type LessonStatus = 'ready' | 'coming_soon';
export type EnrolmentStatus = 'pending' | 'active' | 'cancelled';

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
  createdAt: string;
  updatedAt: string;
  categoryName: string;
  lessonCount: number;
  readyLessonCount: number;
  activePriceCount: number;
}

export interface YogaLesson {
  id?: string;
  dayNumber: number;
  title: string | null;
  videoProvider: string | null;
  videoRef: string | null;
  status: LessonStatus;
}

export interface YogaPriceOption {
  id: string;
  label: string;
  /** Paise. */
  amount: number;
  accessDays: number;
  isActive: boolean;
  position: number;
}

export interface YogaCourseDetail extends Omit<YogaCourseRow, 'categoryName' | 'lessonCount' | 'readyLessonCount' | 'activePriceCount'> {
  category: { id: string; slug: string; name: string } | null;
  lessons: (YogaLesson & { id: string })[];
  priceOptions: YogaPriceOption[];
}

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
}

export interface YogaCustomer {
  id: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface YogaEnrolment {
  id: string;
  courseId: string;
  courseTitle: string;
  status: EnrolmentStatus;
  usable: boolean;
  startsAt: string | null;
  endsAt: string | null;
  endedReason: string | null;
  completedDays: number;
  lengthDays: number | null;
  createdAt: string;
  customer: YogaCustomer;
}

export interface YogaRun {
  id: string;
  level: string;
  startedOn: string;
  endedAt: string | null;
  completedDays: number;
  customer: YogaCustomer;
}

/** Health data: only ever held by the dialog that asked for it. */
export interface YogaRunCheckins {
  run: { id: string; level: string; startedOn: string; endedAt: string | null; quizAnswers: unknown };
  checkins: {
    dayNumber: number;
    mood: string | number | null;
    energy: string | number | null;
    waterGlasses: number | null;
    sleepHours: number | null;
    dietNote: string | null;
    completedAt: string | null;
  }[];
}

export type AccessAction = { action: 'grant'; days: number; reason: string } | { action: 'end'; reason: string };

// ---------- helpers ----------

/** Paise from a rupee string, never a float; null when it is not a valid amount. */
export function rupeesToPaise(text: string): number | null {
  const t = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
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
  /** Per-field messages from a validation error, keyed by the API's path (e.g. `lessons.3.videoRef`). */
  issues: { path: string; message: string }[];
}

const CODE_TEXT: Record<string, string> = {
  slug_locked: 'This course is live, so its address (slug) cannot change. Set it to hidden or coming soon first.',
  slug_taken: 'Another course already uses this slug. Choose a different one.',
  option_not_in_course: 'A price option does not belong to this course. Reload the page and try again.',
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
  enrolments: (p: { q: string; courseId: string; status: string }) => [...ROOT, 'enrolments', p] as const,
  runs: (q: string) => [...ROOT, 'runs', q] as const,
  checkins: (id: string) => [...ROOT, 'checkins', id] as const,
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

/** The list route carries no prices, so the list reads each course's detail (a dozen or so rows). */
export function useYogaCoursePrices(ids: string[]) {
  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: yogaKeys.course(id),
      queryFn: () => api.get<YogaCourseDetail>(`/v1/admin/yoga/courses/${id}`),
    })),
  });
  const out = new Map<string, YogaPriceOption[]>();
  ids.forEach((id, i) => {
    const d = results[i]?.data;
    if (d) out.set(id, d.priceOptions);
  });
  return out;
}

export function useYogaEnrolments(p: { q: string; courseId: string; status: string }) {
  return useQuery({
    queryKey: yogaKeys.enrolments(p),
    queryFn: () => api.get<YogaEnrolment[]>(`/v1/admin/yoga/enrolments${query(p)}`),
  });
}

export function useYogaRuns(q: string) {
  return useQuery({
    queryKey: yogaKeys.runs(q),
    queryFn: () => api.get<YogaRun[]>(`/v1/admin/yoga/challenge/runs${query({ q })}`),
  });
}

/**
 * Health answers. Each call writes an audit row, so: nothing fetches until the component that uses
 * this is mounted (the dialog opens on a click), no refetch, no retry, and the result is dropped
 * the moment the dialog closes (gcTime 0, plus an explicit remove on unmount).
 */
export function useYogaRunCheckins(runId: string) {
  const qc = useQueryClient();
  const key = yogaKeys.checkins(runId);
  useEffect(() => () => qc.removeQueries({ queryKey: key }), [qc, runId]); // eslint-disable-line react-hooks/exhaustive-deps
  return useQuery({
    queryKey: key,
    queryFn: () => api.get<YogaRunCheckins>(`/v1/admin/yoga/challenge/runs/${runId}/checkins`),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    refetchInterval: false,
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
    api.patch<{ id: string }>(`/v1/admin/yoga/courses/${id}`, input),
  );

export const useSaveYogaLessons = () =>
  useInvalidating(({ id, lessons }: { id: string; lessons: YogaLesson[] }) =>
    api.put<unknown>(`/v1/admin/yoga/courses/${id}/lessons`, {
      lessons: lessons.map((l) => ({
        dayNumber: l.dayNumber,
        title: l.title,
        videoProvider: l.videoProvider,
        videoRef: l.videoRef,
        status: l.status,
      })),
    }),
  );

export const useSaveYogaPrices = () =>
  useInvalidating(
    ({
      id,
      options,
    }: {
      id: string;
      options: { id?: string; label: string; amount: number; accessDays: number; isActive: boolean }[];
    }) => api.put<unknown>(`/v1/admin/yoga/courses/${id}/prices`, { options }),
  );

export const useYogaAccess = () =>
  useInvalidating(({ id, body }: { id: string; body: AccessAction }) =>
    api.post<unknown>(`/v1/admin/yoga/enrolments/${id}/access`, body),
  );
