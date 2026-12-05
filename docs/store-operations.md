# Store operations: inventory, tax, prescriptions, reports

The contract for the store-operations features added on `feature/store-backend-admin`. API and
admin UI are built against this file; change it here first if a shape has to change.

Conventions (same as the rest of the engine):

- Money is integer paise. Dates are `YYYY-MM-DD` strings in the store time zone (Asia/Kolkata);
  timestamps are ISO strings.
- Every `/v1/admin` route declares one permission (`apps/api/src/lib/permissions.ts`) and lives in
  a module registered inside `adminRoutes`, which supplies sign-in, MFA, the permission check and
  uuid validation for params named `id` or ending in `Id`.
- Every admin mutation writes exactly one `audit_log` row in the same transaction
  (`auditInTx`), with before and after where something was edited.
- List endpoints page with `?cursor=&limit=` (limit default 50, max 200) and return
  `{ items, nextCursor }`. `nextCursor` is opaque.
- Errors: `{ error: '<code>', ... }` with 400 (invalid input), 404, 409 (state conflict).
- Free-text search input is capped at 100 characters.

## 1. Stock model

`inventory_levels` holds four figures per variant and location, with the invariant
`available = on_hand − committed − unavailable`, each figure ≥ 0.

| Figure | Meaning |
|---|---|
| on_hand | Units physically at the location (sellable or not) |
| committed | Reserved by checkouts not yet paid, or paid orders not yet shipped (COD: until delivered) |
| unavailable | On hand but not sellable: damaged, quarantined, expired |
| available | What the storefront can sell |

Every change to a level or a batch goes through `apps/api/src/lib/inventory.ts`, inside the
caller's transaction, and writes one `inventory_movements` row with the signed delta of each
figure. Replaying a variant's movements reproduces its levels. Nothing else writes
`inventory_levels`, `inventory_batches` or `inventory_movements`.

| Kind | on_hand | available | committed | unavailable | Caused by |
|---|---|---|---|---|---|
| receive | +n | +n | | | Goods in (receipt) |
| adjust | ±n | ±n | | | Manual correction (`inventory.adjust`) |
| count | set | set | | | Stock count: on hand set to the counted figure |
| reserve | | −n | +n | | Checkout creates the payment order |
| release | | +n | −n | | Reservation expired, payment failed, cancelled before capture |
| commit | −n | | −n | | Paid (prepaid) or delivered (COD): units leave |
| return_restock | +n | +n | | | Returned goods back to sellable |
| return_damaged | +n | | | +n | Returned goods kept but not sellable |
| damage | | −n | | +n | Sellable → unavailable |
| expire | | −n | | +n | Batch expiry job |
| write_off | −n | | | −n | Unavailable units destroyed |
| transfer_out / transfer_in | −n / +n | −n / +n | | | Between locations |

### Batches (lot, manufacture and expiry dates)

- Per variant: `variants.track_batches`. The `health` catalogue profile turns it on for new
  variants (`defaults.trackBatches`).
- For a batch-tracked variant, the lots at a location sum to that location's `on_hand`.
- Selling is first-expiry, first-out: `commit` takes units from the lot with the earliest
  `expiry_date` that is not expired (null expiry sorts last), and records each lot used in
  `order_item_allocations` so a recall can list the orders that received a lot.
- Lots expiring within `settings.inventory.minShelfLifeDays` are not sold.
- The expiry job moves each lot past its expiry date to unavailable once (`expired_at`).
- A lot cannot be received already expired. Receiving an existing lot number at the same
  location adds to it; its dates must match.

### Settings (`settings` key `inventory`)

```json
{
  "lowStockThreshold": 5,
  "reservationMinutes": 15,
  "expiryWarningDays": 90,
  "minShelfLifeDays": 0,
  "requireExpiryForBatches": true
}
```

A variant's `low_stock_threshold` overrides the store default. Low means
`0 < available ≤ threshold`; out means `available ≤ 0`.

## 2. Inventory API

All in `routes/admin-inventory.ts`.

| Method and path | Permission | Purpose |
|---|---|---|
| GET `/v1/admin/inventory` | inventory.read | Stock list |
| GET `/v1/admin/inventory/:variantId` | inventory.read | One variant: levels, batches, recent movements |
| PATCH `/v1/admin/inventory/:variantId` | inventory.adjust | `lowStockThreshold`, `trackBatches`, `costAmount` |
| GET `/v1/admin/inventory/movements` | inventory.read | Ledger, filterable |
| POST `/v1/admin/inventory/receive` | inventory.receive | Goods in |
| POST `/v1/admin/inventory/adjust` | inventory.adjust | adjust, count, damage, write_off |
| POST `/v1/admin/inventory/transfer` | inventory.transfer | Between locations |
| GET `/v1/admin/inventory/batches` | inventory.read | Batches, by expiry state |
| PATCH `/v1/admin/inventory/batches/:id` | inventory.adjust | Fix lot number or dates |
| GET `/v1/admin/inventory/batches/:id/orders` | order.read | Recall: orders that received this lot |
| GET `/v1/admin/inventory/export` | inventory.read | CSV |
| POST `/v1/admin/inventory/import` | inventory.adjust | Bulk count or receive from parsed CSV rows |
| GET `/v1/admin/inventory/settings` | settings.read | Inventory settings |
| PUT `/v1/admin/inventory/settings` | settings.manage | Inventory settings |
| GET `/v1/admin/locations` | inventory.read | Locations with stock totals |
| POST `/v1/admin/locations` | location.manage | Create |
| PATCH `/v1/admin/locations/:id` | location.manage | Edit, set default, deactivate |

### Shapes

```ts
type Level = {
  locationId: string; locationName: string;
  onHand: number; available: number; committed: number; unavailable: number;
};

type InventoryRow = {
  variantId: string; productId: string;
  productTitle: string; variantTitle: string | null; // null for a single-variant product
  sku: string | null; imageUrl: string | null;
  productStatus: 'draft' | 'active' | 'archived';
  trackBatches: boolean;
  lowStockThreshold: number;        // effective (variant override or store default)
  costAmount: number | null;
  onHand: number; available: number; committed: number; unavailable: number; // all locations
  isLow: boolean; isOut: boolean;
  nextExpiry: string | null;        // earliest unexpired lot with quantity > 0
  levels: Level[];
};

// GET /v1/admin/inventory?q=&locationId=&status=all|low|out|in_stock&trackBatches=true|false&cursor=&limit=
type InventoryList = {
  items: InventoryRow[]; nextCursor: string | null;
  totals: { variants: number; lowStock: number; outOfStock: number; expiringSoon: number; stockValueAmount: number };
};

type BatchState = 'ok' | 'expiring' | 'expired';
type Batch = {
  id: string; locationId: string; locationName: string;
  batchNumber: string; mfgDate: string | null; expiryDate: string | null;
  quantity: number; unitCostAmount: number | null; supplier: string | null; notes: string | null;
  receivedAt: string; expiredAt: string | null;
  daysToExpiry: number | null; state: BatchState;
};

type Movement = {
  id: string; kind: MovementKind; quantity: number;
  deltaOnHand: number; deltaAvailable: number; deltaCommitted: number; deltaUnavailable: number;
  locationId: string | null; locationName: string | null;
  batchId: string | null; batchNumber: string | null;
  reason: string | null; referenceType: string | null; referenceId: string | null;
  actorUserId: string | null; actorName: string | null; note: string | null;
  createdAt: string;
  // only on the global ledger endpoint:
  variantId?: string; productTitle?: string; variantTitle?: string | null; sku?: string | null;
};

// GET /v1/admin/inventory/:variantId
type InventoryDetail = {
  variant: {
    variantId: string; productId: string; productTitle: string; variantTitle: string | null;
    sku: string | null; hsnCode: string | null; priceAmount: number; costAmount: number | null;
    trackBatches: boolean; lowStockThreshold: number | null; effectiveLowStockThreshold: number;
  };
  totals: { onHand: number; available: number; committed: number; unavailable: number };
  levels: Level[];
  batches: Batch[];               // quantity > 0 first, then emptied lots (most recent 20)
  recentMovements: Movement[];    // newest first, 50
};

// GET /v1/admin/inventory/movements?variantId=&locationId=&kind=&referenceType=&from=&to=&cursor=&limit=
// → { items: Movement[], nextCursor }

// PATCH /v1/admin/inventory/:variantId
// { lowStockThreshold?: number | null; trackBatches?: boolean; costAmount?: number | null }
// Turning trackBatches on with stock on hand needs `openingBatchNumber` (and optional
// `openingExpiryDate`): the existing units at each location become that lot.
// Turning it off is refused (409 batches_hold_stock) while any lot holds units.

// POST /v1/admin/inventory/receive
type ReceiveInput = {
  locationId: string;
  supplier?: string; reference?: string; note?: string;   // reference = supplier invoice number
  lines: Array<{
    variantId: string; quantity: number;                  // quantity ≥ 1
    batchNumber?: string; mfgDate?: string; expiryDate?: string; // batchNumber required when tracked
    unitCostAmount?: number;
  }>;                                                     // 1–200 lines
};
// → { receiptId: string; lines: number; units: number }
// Errors: batch_required, expiry_required, batch_expired, batch_dates_mismatch, location_inactive

// POST /v1/admin/inventory/adjust
type AdjustInput = {
  variantId: string; locationId: string; batchId?: string;  // batchId required when tracked
  kind: 'adjust' | 'count' | 'damage' | 'write_off';
  quantity: number;   // adjust: signed, non-zero; count: counted on-hand figure ≥ 0; damage/write_off: ≥ 1
  reason: 'correction' | 'damaged' | 'expired' | 'lost' | 'theft' | 'found' | 'cycle_count' | 'recall' | 'other';
  note?: string;
};
// → { level: Level; movementId: string }
// Errors: insufficient_available (adjust −, damage), insufficient_unavailable (write_off), batch_required

// POST /v1/admin/inventory/transfer
// { variantId, fromLocationId, toLocationId, quantity, batchId?, note? } → { from: Level; to: Level }
// Moves available units; a lot moves with its dates. Errors: insufficient_available, same_location

// GET /v1/admin/inventory/batches?state=expiring|expired|all&withinDays=&locationId=&q=&cursor=&limit=
// q matches lot number, SKU or product title.
// → { items: Array<Batch & { variantId: string; productTitle: string; variantTitle: string | null; sku: string | null }>, nextCursor }

// GET /v1/admin/inventory/batches/:id/orders
// → { batch: Batch; items: Array<{ orderId: string; orderNumber: string; placedAt: string; quantity: number; status: string; customerName: string | null }> }

// GET /v1/admin/inventory/export?locationId=  → text/csv
// Columns: sku, product, variant, location, on_hand, available, committed, unavailable, batch, mfg_date, expiry_date
// Cells starting with = + - @ are prefixed with ' (CSV injection).

// POST /v1/admin/inventory/import
type ImportInput = {
  locationId: string; mode: 'count' | 'receive'; dryRun: boolean;
  rows: Array<{ sku: string; quantity: number; batchNumber?: string; mfgDate?: string; expiryDate?: string; unitCostAmount?: number }>; // ≤ 2000
};
// → { applied: number; errors: Array<{ row: number; sku: string; error: string }> }
// All-or-nothing: any error and nothing is applied (dryRun reports the same errors).

type Location = {
  id: string; name: string; code: string | null; address: Record<string, string> | null;
  isDefault: boolean; isActive: boolean; createdAt: string;
  skuCount: number; unitsOnHand: number;
};
// GET /v1/admin/locations → { items: Location[] }
// POST { name, code?, address?, isDefault? } → Location
// PATCH /:id { name?, code?, address?, isDefault?, isActive? } → Location
// Errors: location_has_stock (deactivate with on hand > 0), default_location (deactivate default), code_taken
```

## 3. Tax (BR-01, BR-02)

- `products.tax_rate_bps` overrides the store-wide GST rate in `settings.tax`. HSN stays on the
  variant.
- At checkout each order line snapshots `hsn_code`, `tax_rate_bps`, `tax_amount` and its share of
  the order discount (`discount_amount`). The order's `tax_amount` is the sum of its lines. These
  are never recalculated.

## 4. Prescriptions (COM-09)

Off unless the store turns it on. `settings` key `prescriptions`:
`{ "mode": "off" | "upload" | "approved", "validityDays": 180 }`.

- `off`: `rx_required` is ignored at checkout.
- `upload`: a cart with an `rx_required` product needs a prescription id the customer uploaded
  (pending or approved). The order is paid as normal, then held from fulfilment until approved.
- `approved`: checkout needs an approved, unexpired prescription.

Files go to the private `prescriptions` bucket (PDF, JPEG, PNG, WebP; 10 MB) through a signed
upload URL; staff see them only through 60-second signed URLs, and every view is audited.
Nothing about a prescription goes to analytics, logs, push or message bodies.

| Method and path | Permission | Purpose |
|---|---|---|
| POST `/v1/prescriptions/upload-url` | customer | Signed upload URL for a new file |
| POST `/v1/prescriptions` | customer | Register the uploaded file |
| GET `/v1/prescriptions` | customer | Own prescriptions and their status |
| GET `/v1/admin/prescriptions` | prescription.read | Queue, by status |
| GET `/v1/admin/prescriptions/:id/file` | prescription.read | 60-second signed URL (audited) |
| POST `/v1/admin/prescriptions/:id/approve` | prescription.review | `{ validUntil? }` |
| POST `/v1/admin/prescriptions/:id/reject` | prescription.review | `{ reason }` |
| GET/PUT `/v1/admin/prescriptions/settings` | settings.read / settings.manage | Mode and validity |

## 5. Reports (ADM-07)

`routes/admin-reports.ts`, permission `report.read`.

`GET /v1/admin/reports/summary?from=&to=` (default the last 30 days, IST calendar days, max 366):

```ts
type ReportSummary = {
  range: { from: string; to: string };
  sales: {
    grossAmount: number;    // paid orders, before refunds
    refundedAmount: number;
    netAmount: number;
    orders: number; units: number; aovAmount: number;
    taxAmount: number; discountAmount: number; shippingAmount: number;
    codOrders: number; prepaidOrders: number;
  };
  previous: { netAmount: number; orders: number; aovAmount: number }; // same-length period before
  daily: Array<{ date: string; netAmount: number; orders: number }>;  // every day in range, zero-filled
  topProducts: Array<{ productId: string; title: string; units: number; netAmount: number }>; // 10
  funnel: { cartsCreated: number; checkoutsStarted: number; ordersPaid: number }; // from the database
  operations: { toFulfil: number; returnsOpen: number; prescriptionsPending: number };
  stock: { valueAmount: number; lowStock: number; outOfStock: number; expiringSoon: number; expired: number };
};
```

Sessions and traffic come from PostHog and are not part of this endpoint. Figures must match
the database within 1%.

## 6. Returns and payments

- Return requests accept up to 5 photos (`return_requests.photos`), uploaded to the private
  `return-photos` bucket through signed upload URLs; staff view them through signed URLs.
- Nightly payment reconciliation compares the gateway's captured payments and refunds for the
  previous IST day with the `payments` and `refunds` tables and reports every difference
  (`GET /v1/admin/reconciliation?date=`, permission `report.read`).
