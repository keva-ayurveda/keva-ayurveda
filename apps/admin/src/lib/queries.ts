/**
 * React Query hooks for every admin resource. Centralizing fetch + invalidation here means a
 * mutation on one page (e.g. saving a product's stock) automatically refreshes every other place
 * that data is shown (the products list, a second tab, etc.) — no page has to know about any other.
 */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminTabId } from '@store/core';
import {
  api,
  type ActivityType,
  type AdminAppointment,
  type AppointmentNotificationEntry,
  type AppointmentUpdate,
  type AppointmentUpdateResult,
  type AdminCollection,
  type AdminContentBlock,
  type AdminCustomer,
  type AdminCustomerDetail,
  type AdminNotificationFeed,
  type AdminPage,
  type AdminProduct,
  type AdminProductDetail,
  type AdminReturnDetail,
  type AdminReturnSummary,
  type AdminReview,
  type AdminSettings,
  type FeatureFlag,
  type AdminStaffMember,
  type MediaItem,
  type ProductOptions,
  type ReviewCounts,
  type ReviewStatus,
  type StaffRole,
} from './api';

export const queryKeys = {
  products: ['products'] as const,
  product: (id: string) => ['products', id] as const,
  productOptions: ['product-options'] as const,
  collections: ['collections'] as const,
  collection: (id: string) => ['collections', id] as const,
  orders: (filter: string) => ['orders', filter] as const,
  order: (id: string) => ['orders', 'detail', id] as const,
  orderNotifications: (id: string) => ['orders', 'detail', id, 'notifications'] as const,
  customers: ['customers'] as const,
  customer: (id: string) => ['customers', id] as const,
  discounts: ['discounts'] as const,
  staff: ['staff'] as const,
  settings: ['settings'] as const,
  featureFlags: ['feature-flags'] as const,
  whatsappOrderEvents: ['whatsapp', 'order-events'] as const,
  whatsappReminders: ['whatsapp', 'reminders'] as const,
  appointments: (filter: string) => ['appointments', filter] as const,
  pages: ['pages'] as const,
  page: (id: string) => ['pages', id] as const,
  contentBlocks: ['content-blocks'] as const,
  returns: (filter: string) => ['returns', filter] as const,
  return: (id: string) => ['returns', 'detail', id] as const,
  reviews: (filter: string) => ['reviews', filter] as const,
  reviewCounts: ['reviews', 'counts'] as const,
  notifications: (scope: string) => ['notifications', scope] as const,
};

// ---------- products ----------

export function useProducts() {
  return useQuery({
    queryKey: queryKeys.products,
    queryFn: () => api.get<AdminProduct[]>('/v1/admin/products'),
  });
}

export function useProduct(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.product(id ?? ''),
    queryFn: () => api.get<AdminProductDetail>(`/v1/admin/products/${id}`),
    enabled: !!id,
  });
}

export function useProductOptions() {
  return useQuery({
    queryKey: queryKeys.productOptions,
    queryFn: () => api.get<ProductOptions>('/v1/admin/product-options'),
  });
}

export interface SaveProductVariantInput {
  id?: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  priceAmount: number;
  compareAtAmount: number | null;
  sku: string | null;
  /**
   * The stock figure typed (total available across locations), sent only for a field the user
   * edited, and never for a batch-tracked variant. An omitted figure leaves stock as it is.
   */
  available?: number;
  /**
   * The available total the form loaded, sent with `available` for an existing variant: the API
   * applies the difference, so units orders took while the form was open stay taken.
   */
  loadedAvailable?: number;
  isActive: boolean;
  costAmount?: number | null;
  lowStockThreshold?: number | null;
  trackBatches?: boolean;
}

export interface SaveProductInput {
  title: string;
  handle?: string;
  description: string;
  productType: string;
  vendor: string;
  category: string;
  status: 'draft' | 'active' | 'archived';
  metafields: Record<string, string[]>;
  media: MediaItem[];
  tags: string[];
  collectionIds: string[];
  /** GST in basis points; null uses the store rate. */
  taxRateBps: number | null;
  rxRequired: boolean;
  variants: SaveProductVariantInput[];
}

/** Mirrors the two-call save (product fields, then variants) for edits; a single call for create. */
export function useSaveProduct(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveProductInput) => {
      if (id) {
        const { variants, handle: _handle, ...rest } = input;
        await api.patch(`/v1/admin/products/${id}`, rest);
        await api.put(`/v1/admin/products/${id}/variants`, { variants });
      } else {
        await api.post('/v1/admin/products', input);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.products });
      if (id) qc.invalidateQueries({ queryKey: queryKeys.product(id) });
      qc.invalidateQueries({ queryKey: queryKeys.collections });
    },
  });
}

export function useDeleteProduct() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/v1/admin/products/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.products }),
  });
}

// ---------- collections ----------

export function useCollections<T = AdminCollection[]>() {
  return useQuery({
    queryKey: queryKeys.collections,
    queryFn: () => api.get<T>('/v1/admin/collections'),
  });
}

export function useCollection<T>(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.collection(id ?? ''),
    queryFn: () => api.get<T>(`/v1/admin/collections/${id}`),
    enabled: !!id,
  });
}

export function useCreateCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (title: string) => api.post<AdminCollection>('/v1/admin/collections', { title }),
    onSuccess: (created) => {
      // Merge in immediately (rather than just invalidating) so the picker that just created this
      // collection can select it without waiting on a refetch round-trip.
      qc.setQueryData<AdminCollection[]>(queryKeys.collections, (cs) =>
        cs?.some((c) => c.id === created.id)
          ? cs
          : [...(cs ?? []), created].sort((a, b) => a.title.localeCompare(b.title)),
      );
      qc.invalidateQueries({ queryKey: queryKeys.collections });
    },
  });
}

export interface SaveCollectionInput {
  title: string;
  description: string;
  /** Search-listing overrides. Empty strings are normalised to NULL server-side. */
  seoTitle: string;
  seoDescription: string;
  isFeatured: boolean;
  /** Shown in the store (sets or clears its publish date). */
  published: boolean;
  /** The collection's picture (a URL in the store's media storage), or null for none. */
  imagePath: string | null;
  productIds: string[];
}

export function useSaveCollection(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveCollectionInput) =>
      id
        ? api.patch(`/v1/admin/collections/${id}`, input)
        : api.post('/v1/admin/collections', input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.collections });
      if (id) qc.invalidateQueries({ queryKey: queryKeys.collection(id) });
    },
  });
}

/**
 * Shows or hides one collection in the store, straight from the list. The row flips at once and
 * flips back if the save fails.
 */
export function useSetCollectionPublished() {
  const qc = useQueryClient();
  type Row = { id: string; publishedAt: string | null };
  return useMutation({
    mutationFn: ({ id, published }: { id: string; published: boolean }) =>
      api.patch(`/v1/admin/collections/${id}`, { published }),
    onMutate: async ({ id, published }) => {
      await qc.cancelQueries({ queryKey: queryKeys.collections });
      const before = qc.getQueryData<Row[]>(queryKeys.collections);
      qc.setQueryData<Row[]>(queryKeys.collections, (cs) =>
        cs?.map((c) =>
          c.id === id ? { ...c, publishedAt: published ? (c.publishedAt ?? new Date().toISOString()) : null } : c,
        ),
      );
      return { before };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.before) qc.setQueryData(queryKeys.collections, ctx.before);
    },
    onSettled: (_d, _e, { id }) => {
      qc.invalidateQueries({ queryKey: queryKeys.collections });
      qc.invalidateQueries({ queryKey: queryKeys.collection(id) });
    },
  });
}

export function useDeleteCollection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/v1/admin/collections/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.collections }),
  });
}

// ---------- orders ----------

export interface AdminOrder {
  id: string;
  orderNumber: string;
  email: string | null;
  phone: string | null;
  status: string;
  paymentMethod: 'prepaid' | 'cod';
  paymentStatus: string;
  fulfillmentStatus: string;
  deliveryStatus: string;
  totalAmount: number;
  createdAt: string;
}

export function useOrders(filter: string) {
  return useQuery({
    queryKey: queryKeys.orders(filter),
    queryFn: () => api.get<AdminOrder[]>(`/v1/admin/orders${filter}`),
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.order(id ?? ''),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    queryFn: () => api.get<any>(`/v1/admin/orders/${id}`),
    enabled: !!id,
  });
}

/** Fulfillment/deliver/cancel/refund all live under /v1/admin/orders/:id/<action>. */
export function useOrderAction(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body }: { action: string; body: unknown }) =>
      api.post(`/v1/admin/orders/${id}/${action}`, body),
    onSuccess: () => {
      if (id) qc.invalidateQueries({ queryKey: queryKeys.order(id) });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

export interface OrderNotification {
  id: string;
  template: string;
  status: 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped';
  recipient: string;
  errorCode: string | null;
  errorMessage: string | null;
  payload: { event?: string } | null;
  sentAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  createdAt: string;
}

/**
 * Customer notification log for one order. Sends happen asynchronously after the action that
 * triggers them, so this polls briefly rather than showing a stale "queued" until manual refresh.
 */
export function useOrderNotifications(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.orderNotifications(id ?? ''),
    queryFn: () =>
      api.get<{ notifications: OrderNotification[] }>(`/v1/admin/orders/${id}/notifications`),
    enabled: !!id,
    refetchInterval: (query) =>
      query.state.data?.notifications.some((n) => n.status === 'queued' || n.status === 'sent')
        ? 15000
        : false,
  });
}

// ---------- customers ----------

export function useCustomers() {
  return useQuery({
    queryKey: queryKeys.customers,
    queryFn: () => api.get<AdminCustomer[]>('/v1/admin/customers'),
  });
}

export function useCustomer(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.customer(id ?? ''),
    queryFn: () => api.get<AdminCustomerDetail>(`/v1/admin/customers/${id}`),
    enabled: !!id,
  });
}

// ---------- discounts ----------

export interface Discount {
  id: string;
  title: string;
  code: string | null;
  method: 'automatic' | 'code';
  type: 'percentage' | 'fixed_amount' | 'free_shipping' | 'buy_x_get_y';
  value: number | null;
  prepaidOnly: boolean;
  minSubtotalAmount: number | null;
  startsAt: string | null;
  endsAt: string | null;
  usedCount: number;
  isActive: boolean;
}

export function useDiscounts() {
  return useQuery({
    queryKey: queryKeys.discounts,
    queryFn: () => api.get<Discount[]>('/v1/admin/discounts'),
  });
}

export function useSaveDiscount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: Record<string, unknown> }) =>
      id
        ? api.patch(`/v1/admin/discounts/${id}`, payload)
        : api.post('/v1/admin/discounts', payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.discounts }),
  });
}

export function useToggleDiscount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (d: Discount) =>
      api.patch(`/v1/admin/discounts/${d.id}`, { isActive: !d.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.discounts }),
  });
}

// ---------- staff ----------

export function useStaff() {
  return useQuery({
    queryKey: queryKeys.staff,
    queryFn: () => api.get<AdminStaffMember[]>('/v1/admin/staff'),
  });
}

export function useInviteStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      email: string;
      password?: string;
      role: StaffRole;
      tabs?: AdminTabId[] | null;
      promoteExisting?: boolean;
    }) =>
      api.post('/v1/admin/staff', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.staff }),
  });
}

export function useChangeStaffRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: StaffRole }) =>
      api.patch(`/v1/admin/staff/${userId}`, { role }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.staff }),
  });
}

/** Set a member's tabs (and, from a quick pick, their role) in one audited change. Owner only. */
export function useSetStaffAccess() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role, tabs }: { userId: string; role?: StaffRole; tabs: AdminTabId[] | null }) =>
      api.patch(`/v1/admin/staff/${userId}`, role ? { role, tabs } : { tabs }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.staff }),
  });
}

export function useToggleStaffActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (m: AdminStaffMember) =>
      api.patch(`/v1/admin/staff/${m.userId}`, { isActive: !m.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.staff }),
  });
}

export function useResetStaffPassword() {
  return useMutation({
    mutationFn: ({ userId, password }: { userId: string; password: string }) =>
      api.post(`/v1/admin/staff/${userId}/reset-password`, { password }),
  });
}

export function useRemoveStaff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => api.del(`/v1/admin/staff/${userId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.staff }),
  });
}

// ---------- settings ----------

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => api.get<AdminSettings>('/v1/admin/settings'),
  });
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    // Partial: a manager may only send `returns` (the API refuses payment/delivery keys from them).
    mutationFn: (input: Partial<AdminSettings>) => api.patch('/v1/admin/settings', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.settings }),
  });
}

// ---------- feature flags ----------

export function useFeatureFlags() {
  return useQuery({
    queryKey: queryKeys.featureFlags,
    queryFn: () => api.get<FeatureFlag[]>('/v1/admin/feature-flags'),
  });
}

/**
 * Appointments come from the website form (`appointments` flag) or the WhatsApp menu
 * (`whatsapp_bot` flag), so the Appointments page shows while either is on.
 */
export const APPOINTMENT_FLAGS = ['appointments', 'whatsapp_bot'] as const;

// ---------- WhatsApp order updates ----------

/** Which order events message the customer automatically (settings key whatsapp_order_events). */
export interface WhatsAppOrderEvents {
  events: string[];
  /** Every event the engine can send, in display order. */
  all: string[];
}

export function useWhatsAppOrderEvents() {
  return useQuery({
    queryKey: queryKeys.whatsappOrderEvents,
    queryFn: () => api.get<WhatsAppOrderEvents>('/v1/admin/whatsapp/order-events'),
  });
}

export function useSaveWhatsAppOrderEvents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (events: string[]) => api.put<WhatsAppOrderEvents>('/v1/admin/whatsapp/order-events', { events }),
    onSuccess: (saved) => qc.setQueryData(queryKeys.whatsappOrderEvents, saved),
  });
}

/** Appointment reminders on WhatsApp (settings key whatsapp_reminders). */
export interface WhatsAppReminders {
  enabled: boolean;
  hoursBefore: number[];
}

export function useWhatsAppReminders() {
  return useQuery({
    queryKey: queryKeys.whatsappReminders,
    queryFn: () => api.get<WhatsAppReminders>('/v1/admin/whatsapp/reminders'),
  });
}

export function useSaveWhatsAppReminders() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: WhatsAppReminders) => api.put<WhatsAppReminders>('/v1/admin/whatsapp/reminders', value),
    onSuccess: (saved) => qc.setQueryData(queryKeys.whatsappReminders, saved),
  });
}

// ---------- appointments ----------

/** How often the open Appointments list asks for new requests. */
const APPOINTMENT_POLL_MS = 30_000;

/**
 * `status`, `kind` and `source` are comma-separated lists; empty means all. `q` is a search (the server
 * decides whether it is a phone number or text). Polls while the tab is in front, and the rows
 * already shown stay on screen while a new filter or search loads.
 */
export function useAppointments(
  // location, from and to: appointments (Keva-owned module, see APPOINTMENTS.md)
  filter: { status?: string; kind?: string; source?: string; location?: string; from?: string; to?: string; q?: string },
  enabled = true,
) {
  const q = new URLSearchParams();
  if (filter.status) q.set('status', filter.status);
  if (filter.kind) q.set('kind', filter.kind);
  if (filter.source) q.set('source', filter.source);
  if (filter.location) q.set('location', filter.location);
  if (filter.from) q.set('from', filter.from);
  if (filter.to) q.set('to', filter.to);
  if (filter.q) q.set('q', filter.q);
  const qs = q.toString();
  return useQuery({
    queryKey: queryKeys.appointments(qs),
    queryFn: () => api.get<AdminAppointment[]>(`/v1/admin/appointments${qs ? `?${qs}` : ''}`),
    enabled,
    placeholderData: keepPreviousData,
    // Every 30 s for new bookings; every 5 s while a WhatsApp confirmation is on its way, so its
    // badge moves on (Queued → Delivered) without a manual refresh.
    refetchInterval: (query) => (query.state.data?.some(awaitingDelivery) ? 5000 : APPOINTMENT_POLL_MS),
    refetchIntervalInBackground: false,
  });
}

/** Polling stops 2 minutes after a message was logged, whatever its status. */
const DELIVERY_POLL_MS = 2 * 60_000;

function awaitingDelivery(appt: AdminAppointment): boolean {
  const list = appt.answers?._notifications;
  if (!Array.isArray(list)) return false;
  return (list as AppointmentNotificationEntry[]).some(
    (n) =>
      n.channel === 'session' &&
      (n.outcome === 'queued' || n.outcome === 'sent') &&
      Date.now() - new Date(n.at).getTime() < DELIVERY_POLL_MS,
  );
}

export function useUpdateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: AppointmentUpdate }) =>
      api.patch<AppointmentUpdateResult>(`/v1/admin/appointments/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['appointments'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

// ---------- returns ----------

export function useReturns(status: string) {
  return useQuery({
    queryKey: queryKeys.returns(status),
    queryFn: () =>
      api.get<AdminReturnSummary[]>(
        `/v1/admin/returns${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      ),
  });
}

export function useReturn(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.return(id ?? ''),
    queryFn: () => api.get<AdminReturnDetail>(`/v1/admin/returns/${id}`),
    enabled: !!id,
  });
}

/** approve / reject / receive / refund all live under /v1/admin/returns/:id/<action>. */
export function useReturnAction(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, body }: { action: string; body: unknown }) =>
      api.post(`/v1/admin/returns/${id}/${action}`, body),
    onSuccess: () => {
      if (id) qc.invalidateQueries({ queryKey: queryKeys.return(id) });
      qc.invalidateQueries({ queryKey: ['returns'] });
      qc.invalidateQueries({ queryKey: ['orders'] });
    },
  });
}

// ---------- content: pages ----------

export function usePages() {
  return useQuery({
    queryKey: queryKeys.pages,
    queryFn: () => api.get<AdminPage[]>('/v1/admin/pages'),
  });
}

export function usePage(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.page(id ?? ''),
    queryFn: () => api.get<AdminPage>(`/v1/admin/pages/${id}`),
    enabled: !!id,
  });
}

export function useSavePage(id: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      id ? api.patch(`/v1/admin/pages/${id}`, payload) : api.post('/v1/admin/pages', payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.pages });
      if (id) qc.invalidateQueries({ queryKey: queryKeys.page(id) });
    },
  });
}

export function useDeletePage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/v1/admin/pages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.pages }),
  });
}

// ---------- content: homepage blocks ----------

export function useContentBlocks() {
  return useQuery({
    queryKey: queryKeys.contentBlocks,
    queryFn: () => api.get<AdminContentBlock[]>('/v1/admin/content-blocks'),
  });
}

export function useSaveContentBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string | null; payload: Record<string, unknown> }) =>
      id
        ? api.patch(`/v1/admin/content-blocks/${id}`, payload)
        : api.post('/v1/admin/content-blocks', payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contentBlocks }),
  });
}

export function useToggleContentBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: AdminContentBlock) =>
      api.patch(`/v1/admin/content-blocks/${b.id}`, { isActive: !b.isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contentBlocks }),
  });
}

export function useDeleteContentBlock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/v1/admin/content-blocks/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.contentBlocks }),
  });
}

// ---------- reviews ----------

export function useReviews(status: string) {
  return useQuery({
    queryKey: queryKeys.reviews(status),
    queryFn: () =>
      api.get<AdminReview[]>(
        `/v1/admin/reviews${status ? `?status=${encodeURIComponent(status)}` : ''}`,
      ),
  });
}

export function useReviewCounts() {
  return useQuery({
    queryKey: queryKeys.reviewCounts,
    queryFn: () => api.get<ReviewCounts>('/v1/admin/reviews/counts'),
  });
}

/** Approve / reject, or attach a public staff reply. */
export function useUpdateReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      patch,
    }: {
      id: string;
      patch: { status?: ReviewStatus; staffReply?: string | null };
    }) => api.patch(`/v1/admin/reviews/${id}`, patch),
    // The row can leave the current filter entirely, so refresh the list and the badges.
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}

export function useDeleteReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.del(`/v1/admin/reviews/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}

// ---------- notifications ----------

/** How often the bell asks for new activity while a tab sits open. */
const NOTIFICATION_POLL_MS = 60_000;

/** Rows the bell dropdown holds. Part of its cache identity, so both readers must agree on it. */
export const BELL_LIMIT = 12;

/**
 * The admin activity feed. `scope` names the caller ('bell', 'page:all', 'page:order_placed'…)
 * so the compact bell list and the full page can hold different slices without evicting each
 * other, while both still live under the ['notifications'] prefix for bulk invalidation.
 */
export function useNotifications(
  scope: string,
  opts: { limit?: number; types?: ActivityType[] } = {},
) {
  const params = new URLSearchParams();
  if (opts.limit) params.set('limit', String(opts.limit));
  if (opts.types?.length) params.set('types', opts.types.join(','));
  const qs = params.toString();

  return useQuery({
    queryKey: queryKeys.notifications(scope),
    queryFn: () => api.get<AdminNotificationFeed>(`/v1/admin/notifications${qs ? `?${qs}` : ''}`),
    // Orders arrive while nobody is touching the keyboard; the badge has to find them on its own.
    refetchInterval: NOTIFICATION_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

/**
 * The unfiltered feed behind the bell.
 *
 * Also the one honest source of "how many unread are there in total": a filtered feed only counts
 * unread of that type, while "mark all read" always clears everything — so a filtered count next
 * to that button would promise the wrong number. The Notifications page subscribes to this same
 * query key, which costs no extra request; it just reads the entry the bell is already polling.
 */
export function useBellFeed() {
  return useNotifications('bell', { limit: BELL_LIMIT });
}

/**
 * Apply a read change to every cached feed slice at once.
 *
 * Optimistic rather than invalidate-and-wait because clicking a notification also navigates:
 * a round-trip's worth of delay means the row is gone from view before it ever looks read.
 */
function patchFeeds(qc: ReturnType<typeof useQueryClient>, isRead: (key: string) => boolean) {
  qc.setQueriesData<AdminNotificationFeed>({ queryKey: ['notifications'] }, (feed) => {
    if (!feed) return feed;
    const items = feed.items.map((n) => (n.read || !isRead(n.key) ? n : { ...n, read: true }));
    // Recount rather than subtracting: `unread` covers the server's full window, which is at
    // least as large as `items`, so the delta we can see is the most we may safely take off.
    const cleared = feed.items.reduce(
      (n, item) => n + (!item.read && isRead(item.key) ? 1 : 0),
      0,
    );
    return { ...feed, items, unread: Math.max(0, feed.unread - cleared) };
  });
}

/** Mark specific items read — what opening one from the bell does. */
export function useMarkNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (keys: string[]) => api.post('/v1/admin/notifications/read', { keys }),
    onMutate: (keys) => {
      const set = new Set(keys);
      patchFeeds(qc, (key) => set.has(key));
    },
    // Re-sync on both paths: on failure to undo the optimistic clear, on success to pick up
    // anything that arrived in the meantime.
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ seenAt: string }>('/v1/admin/notifications/read-all', {}),
    onMutate: () => {
      patchFeeds(qc, () => true);
      // The badge covers items beyond the page we hold, and all of them just went read.
      qc.setQueriesData<AdminNotificationFeed>({ queryKey: ['notifications'] }, (feed) =>
        feed ? { ...feed, unread: 0 } : feed,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
