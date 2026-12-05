/**
 * Inventory and locations: types from docs/store-operations.md §1–2 and the TanStack Query hooks
 * the inventory screens use. Every mutation invalidates every inventory and location query plus
 * the product list (it shows stock), so one change refreshes every place that figure is shown.
 */
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { api } from './api';
import { supabase } from './supabase';

// ---------- contract types ----------

export type Level = {
  locationId: string;
  locationName: string;
  onHand: number;
  available: number;
  committed: number;
  unavailable: number;
};

export type InventoryRow = {
  variantId: string;
  productId: string;
  productTitle: string;
  /** null for a single-variant product */
  variantTitle: string | null;
  sku: string | null;
  imageUrl: string | null;
  productStatus: 'draft' | 'active' | 'archived';
  trackBatches: boolean;
  /** effective: the variant override or the store default */
  lowStockThreshold: number;
  costAmount: number | null;
  onHand: number;
  available: number;
  committed: number;
  unavailable: number;
  isLow: boolean;
  isOut: boolean;
  /** earliest unexpired lot with quantity > 0 */
  nextExpiry: string | null;
  levels: Level[];
};

export type InventoryTotals = {
  variants: number;
  lowStock: number;
  outOfStock: number;
  expiringSoon: number;
  stockValueAmount: number;
};

export type InventoryList = {
  items: InventoryRow[];
  nextCursor: string | null;
  totals: InventoryTotals;
};

export type StockStatus = 'all' | 'low' | 'out' | 'in_stock';

export type InventoryListParams = {
  q?: string;
  locationId?: string;
  status?: StockStatus;
  /** '' = either */
  trackBatches?: '' | 'true' | 'false';
};

export type BatchState = 'ok' | 'expiring' | 'expired';

export type Batch = {
  id: string;
  locationId: string;
  locationName: string;
  batchNumber: string;
  mfgDate: string | null;
  expiryDate: string | null;
  quantity: number;
  unitCostAmount: number | null;
  supplier: string | null;
  notes: string | null;
  receivedAt: string;
  expiredAt: string | null;
  daysToExpiry: number | null;
  state: BatchState;
};

export type BatchListItem = Batch & {
  variantId: string;
  productTitle: string;
  variantTitle: string | null;
  sku: string | null;
};

export type MovementKind =
  | 'receive'
  | 'adjust'
  | 'count'
  | 'reserve'
  | 'release'
  | 'commit'
  | 'return_restock'
  | 'return_damaged'
  | 'damage'
  | 'expire'
  | 'write_off'
  | 'transfer_out'
  | 'transfer_in';

export type Movement = {
  id: string;
  kind: MovementKind;
  quantity: number;
  deltaOnHand: number;
  deltaAvailable: number;
  deltaCommitted: number;
  deltaUnavailable: number;
  locationId: string | null;
  locationName: string | null;
  batchId: string | null;
  batchNumber: string | null;
  reason: string | null;
  referenceType: string | null;
  referenceId: string | null;
  actorUserId: string | null;
  actorName: string | null;
  note: string | null;
  createdAt: string;
  // only on the global ledger endpoint:
  variantId?: string;
  productTitle?: string;
  variantTitle?: string | null;
  sku?: string | null;
};

export type InventoryDetail = {
  variant: {
    variantId: string;
    productId: string;
    productTitle: string;
    variantTitle: string | null;
    sku: string | null;
    hsnCode: string | null;
    priceAmount: number;
    costAmount: number | null;
    trackBatches: boolean;
    lowStockThreshold: number | null;
    effectiveLowStockThreshold: number;
  };
  totals: { onHand: number; available: number; committed: number; unavailable: number };
  levels: Level[];
  /** quantity > 0 first, then emptied lots (most recent 20) */
  batches: Batch[];
  /** newest first, 50 */
  recentMovements: Movement[];
};

export type UpdateInventoryItemInput = {
  lowStockThreshold?: number | null;
  trackBatches?: boolean;
  costAmount?: number | null;
  /** Needed when turning trackBatches on while units are on hand: they become this lot. */
  openingBatchNumber?: string;
  openingExpiryDate?: string;
};

export type ReceiveLine = {
  variantId: string;
  quantity: number;
  batchNumber?: string;
  mfgDate?: string;
  expiryDate?: string;
  unitCostAmount?: number;
};

export type ReceiveInput = {
  locationId: string;
  supplier?: string;
  /** supplier invoice number */
  reference?: string;
  note?: string;
  lines: ReceiveLine[];
};

export type ReceiveResult = { receiptId: string; lines: number; units: number };

export type AdjustKind = 'adjust' | 'count' | 'damage' | 'write_off';

export type AdjustReason =
  | 'correction'
  | 'damaged'
  | 'expired'
  | 'lost'
  | 'theft'
  | 'found'
  | 'cycle_count'
  | 'recall'
  | 'other';

export type AdjustInput = {
  variantId: string;
  locationId: string;
  /** required when the variant is batch-tracked */
  batchId?: string;
  kind: AdjustKind;
  /** adjust: signed, non-zero; count: counted on-hand figure ≥ 0; damage/write_off: ≥ 1 */
  quantity: number;
  reason: AdjustReason;
  note?: string;
};

export type TransferInput = {
  variantId: string;
  fromLocationId: string;
  toLocationId: string;
  quantity: number;
  batchId?: string;
  note?: string;
};

/** The API also takes `notes` and `unitCostAmount`; this screen edits the fields below. */
export type UpdateBatchInput = {
  batchNumber?: string;
  mfgDate?: string | null;
  expiryDate?: string | null;
  supplier?: string | null;
};

export type BatchOrders = {
  batch: Batch;
  items: Array<{
    orderId: string;
    orderNumber: string;
    placedAt: string;
    quantity: number;
    status: string;
    customerName: string | null;
  }>;
};

export type BatchListParams = {
  state: 'expiring' | 'expired' | 'all';
  withinDays?: number;
  locationId?: string;
  q?: string;
};

export type ImportRow = {
  sku: string;
  quantity: number;
  batchNumber?: string;
  mfgDate?: string;
  expiryDate?: string;
  unitCostAmount?: number;
};

export type ImportInput = {
  locationId: string;
  mode: 'count' | 'receive';
  dryRun: boolean;
  rows: ImportRow[];
};

export type ImportResult = {
  applied: number;
  /** `row` is 1-based: the position in the `rows` sent (the CSV header is not sent, so not counted). */
  errors: Array<{ row: number; sku: string; error: string }>;
};

export type InventorySettings = {
  lowStockThreshold: number;
  reservationMinutes: number;
  expiryWarningDays: number;
  minShelfLifeDays: number;
  requireExpiryForBatches: boolean;
};

export type Location = {
  id: string;
  name: string;
  code: string | null;
  address: Record<string, string> | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: string;
  skuCount: number;
  unitsOnHand: number;
};

export type LocationInput = {
  name?: string;
  code?: string | null;
  address?: Record<string, string> | null;
  isDefault?: boolean;
  isActive?: boolean;
};

// ---------- limits from the contract ----------

export const SEARCH_MAX = 100;
export const RECEIVE_MAX_LINES = 200;
export const IMPORT_MAX_ROWS = 2000;
/** Text lengths the API accepts (longer is refused as `invalid`). */
export const BATCH_NUMBER_MAX = 64;
export const SUPPLIER_MAX = 120;
export const NOTE_MAX = 500;
const PAGE = 50;

// ---------- errors ----------

/**
 * api.ts throws `Error("<status>: <body>")`. Split that back into the status and the JSON body
 * so screens can show a sentence instead of a raw response.
 */
export function parseApiError(e: unknown): {
  status: number | null;
  code: string | null;
  body: Record<string, unknown> | null;
} {
  const message = e instanceof Error ? e.message : String(e);
  const match = /^(\d{3}):\s*([\s\S]*)$/.exec(message);
  if (!match) return { status: null, code: null, body: null };
  const status = Number(match[1]);
  try {
    const body = JSON.parse(match[2] ?? '') as Record<string, unknown>;
    return { status, code: typeof body.error === 'string' ? body.error : null, body };
  } catch {
    return { status, code: null, body: null };
  }
}

/** Plain-sentence messages for the contract's error codes (§2) and the admin plugin's own. */
const ERROR_MESSAGES: Record<string, string> = {
  batch_required: 'This variant is batch-tracked. Choose or enter a batch.',
  expiry_required: 'Enter an expiry date for this batch.',
  batch_expired:
    'That batch is past its expiry date. An expired batch cannot be received, added to, counted or have its dates changed; write its units off instead.',
  batch_dates_mismatch:
    'A batch with this number already exists at this location with different dates. Use the same manufacture and expiry dates, or a different batch number.',
  location_inactive: 'That location is inactive. Reactivate it or choose another location.',
  insufficient_available:
    'There are not enough available units for this. Committed and unavailable units cannot be used.',
  insufficient_unavailable:
    'Not enough units are marked unavailable (damaged or expired). Only those units can be written off, and a count cannot go below them.',
  same_location: 'Choose a destination that is different from the source location.',
  batches_hold_stock: 'Batch tracking cannot be turned off while any batch still holds units.',
  opening_batch_required:
    'Enter an opening batch number. The units already on hand become that batch.',
  location_has_stock:
    'This location still holds stock. Transfer or write off its units before deactivating it.',
  default_location:
    'The default location cannot be deactivated. Make another location the default first.',
  code_taken: 'Another location already uses this code.',
  batch_number_taken: 'Another batch of this variant at this location already uses that number.',
  unknown_sku: 'No variant has this SKU.',
  ambiguous_sku: 'More than one variant has this SKU (ignoring upper and lower case). Make the SKUs unique first.',
  invalid_quantity: 'The quantity is not a valid number for this mode.',
  invalid_date:
    'A date was not accepted. Use real dates; the manufacture date cannot be in the future or after the expiry date.',
  insufficient_committed: 'There are not enough committed units for this change.',
  insufficient_on_hand: 'There are not enough units on hand for this change.',
  batch_tracked: 'This variant is batch-tracked, so this change has to name a batch.',
  unavailable_stock:
    'Some units here are unavailable (damaged or expired). Write them off before making this change.',
  duplicate_row: 'This SKU and batch appear more than once in the file. A count can set only one figure for each.',
  variant_not_found: 'This variant no longer exists.',
  location_not_found: 'That location no longer exists.',
  batch_not_found: 'That batch no longer exists.',
  invalid: 'Some of the values were not accepted. Check the form and try again.',
  invalid_cursor: 'The list changed while loading more. Reload the page.',
  'query too long': `Search text can be at most ${SEARCH_MAX} characters.`,
  unauthorized: 'Your session has ended. Sign in again.',
  MFA_REQUIRED: 'Complete two-factor sign-in, then try again.',
  forbidden: 'Your role does not allow this action.',
  'not found': 'This record no longer exists.',
  not_found: 'This record no longer exists.',
  internal_error: 'The server hit an error. Try again, and report it if it keeps happening.',
};

/** Human-readable text for any thrown API or network error. */
export function inventoryErrorMessage(e: unknown): string {
  if (e instanceof TypeError) return 'Could not reach the server. Check the connection and try again.';
  const { status, code } = parseApiError(e);
  if (code && ERROR_MESSAGES[code]) return ERROR_MESSAGES[code];
  if (status === 401) return ERROR_MESSAGES.unauthorized!;
  if (status === 403) return ERROR_MESSAGES.forbidden!;
  if (status === 404) return ERROR_MESSAGES.not_found!;
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status !== null && status >= 500) return ERROR_MESSAGES.internal_error!;
  if (code) return describeCode(code);
  return e instanceof Error ? e.message : String(e);
}

/** A row-level code (import errors) as a sentence; unknown codes read as words. */
export function describeCode(code: string): string {
  const known = ERROR_MESSAGES[code];
  if (known) return known;
  const words = code.replace(/[_-]+/g, ' ').trim();
  return words ? `${words.charAt(0).toUpperCase()}${words.slice(1)}.` : 'Unknown error.';
}

// ---------- query keys ----------

export const inventoryKeys = {
  all: ['inventory'] as const,
  list: (p: InventoryListParams) => ['inventory', 'list', p] as const,
  search: (q: string) => ['inventory', 'search', q] as const,
  detail: (variantId: string) => ['inventory', 'detail', variantId] as const,
  movements: (variantId: string) => ['inventory', 'movements', variantId] as const,
  batches: (p: BatchListParams) => ['inventory', 'batches', p] as const,
  batchOrders: (batchId: string) => ['inventory', 'batch-orders', batchId] as const,
  settings: ['inventory', 'settings'] as const,
};

export const locationKeys = { all: ['locations'] as const };

function invalidateStock(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: inventoryKeys.all });
  void qc.invalidateQueries({ queryKey: locationKeys.all });
  void qc.invalidateQueries({ queryKey: ['products'] });
}

function qs(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// ---------- queries ----------

export function useInventoryList(params: InventoryListParams) {
  return useInfiniteQuery({
    queryKey: inventoryKeys.list(params),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<InventoryList>(
        `/v1/admin/inventory${qs({
          q: params.q?.trim().slice(0, SEARCH_MAX),
          locationId: params.locationId,
          status: params.status && params.status !== 'all' ? params.status : undefined,
          trackBatches: params.trackBatches,
          cursor: pageParam,
          limit: PAGE,
        })}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Variant search for the goods-in line editor: the stock list endpoint, first 10 matches. */
export function useVariantSearch(q: string) {
  const query = q.trim().slice(0, SEARCH_MAX);
  return useQuery({
    queryKey: inventoryKeys.search(query),
    queryFn: () => api.get<InventoryList>(`/v1/admin/inventory${qs({ q: query, limit: 10 })}`),
    enabled: query.length > 0,
    staleTime: 30_000,
  });
}

export function useInventoryDetail(variantId: string | undefined) {
  return useQuery({
    queryKey: inventoryKeys.detail(variantId ?? ''),
    queryFn: () => api.get<InventoryDetail>(`/v1/admin/inventory/${variantId}`),
    enabled: !!variantId,
  });
}

/**
 * Older movements for one variant. The detail endpoint already carries the newest 50, so this
 * stays idle until the first "Load more": that first page asks for 100 (the 50 on screen and the
 * next 50) and later pages follow the cursor.
 */
export function useVariantMovements(variantId: string | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: inventoryKeys.movements(variantId ?? ''),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<{ items: Movement[]; nextCursor: string | null }>(
        `/v1/admin/inventory/movements${qs({
          variantId,
          cursor: pageParam,
          limit: pageParam ? PAGE : PAGE * 2,
        })}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: !!variantId && enabled,
  });
}

export function useBatches(params: BatchListParams) {
  return useInfiniteQuery({
    queryKey: inventoryKeys.batches(params),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<{ items: BatchListItem[]; nextCursor: string | null }>(
        `/v1/admin/inventory/batches${qs({
          state: params.state,
          withinDays: params.state === 'expired' ? undefined : params.withinDays,
          locationId: params.locationId,
          q: params.q?.trim().slice(0, SEARCH_MAX),
          cursor: pageParam,
          limit: PAGE,
        })}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useBatchOrders(batchId: string | null) {
  return useQuery({
    queryKey: inventoryKeys.batchOrders(batchId ?? ''),
    queryFn: () => api.get<BatchOrders>(`/v1/admin/inventory/batches/${batchId}/orders`),
    enabled: !!batchId,
  });
}

export function useInventorySettings() {
  return useQuery({
    queryKey: inventoryKeys.settings,
    queryFn: () => api.get<InventorySettings>('/v1/admin/inventory/settings'),
    staleTime: 60_000,
  });
}

export function useLocations() {
  return useQuery({
    queryKey: locationKeys.all,
    queryFn: () => api.get<{ items: Location[] }>('/v1/admin/locations'),
    select: (d) => d.items,
  });
}

// ---------- mutations ----------

export function useUpdateInventoryItem(variantId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateInventoryItemInput) => api.patch(`/v1/admin/inventory/${variantId}`, input),
    onSuccess: () => invalidateStock(qc),
  });
}

export function useReceiveStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ReceiveInput) => api.post<ReceiveResult>('/v1/admin/inventory/receive', input),
    onSuccess: () => invalidateStock(qc),
  });
}

export function useAdjustStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: AdjustInput) =>
      api.post<{ level: Level; movementId: string }>('/v1/admin/inventory/adjust', input),
    onSuccess: () => invalidateStock(qc),
  });
}

export function useTransferStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: TransferInput) =>
      api.post<{ from: Level; to: Level }>('/v1/admin/inventory/transfer', input),
    onSuccess: () => invalidateStock(qc),
  });
}

export function useUpdateBatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBatchInput }) =>
      api.patch<Batch>(`/v1/admin/inventory/batches/${id}`, input),
    onSuccess: () => invalidateStock(qc),
  });
}

/** Dry runs change nothing, so only an applied import invalidates. */
export function useImportInventory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportInput) => api.post<ImportResult>('/v1/admin/inventory/import', input),
    onSuccess: (res, input) => {
      if (!input.dryRun && res.errors.length === 0) invalidateStock(qc);
    },
  });
}

export function useCreateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: LocationInput & { name: string }) => api.post<Location>('/v1/admin/locations', input),
    onSuccess: () => invalidateStock(qc),
  });
}

export function useUpdateLocation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: LocationInput }) =>
      api.patch<Location>(`/v1/admin/locations/${id}`, input),
    onSuccess: () => invalidateStock(qc),
  });
}

// ---------- CSV export ----------

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000';

/**
 * Downloads the stock CSV. Same base URL and bearer token as lib/api.ts, but read as a blob
 * rather than JSON, then saved through a temporary object URL.
 */
export async function downloadInventoryCsv(locationId?: string): Promise<void> {
  const headers: Record<string, string> = {};
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${BASE}/v1/admin/inventory/export${qs({ locationId })}`, { headers });
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const filename = named ? decodeURIComponent(named) : `inventory-${istDate}.csv`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser a tick to start the download before the URL is revoked.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
