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

`commit` and `release` move exactly the units asked for, or refuse with 409
`insufficient_committed` (`{ variantId, requested, held }`) and change nothing: they never take
fewer, and never units another order holds. A transaction that moves stock for several variants
takes them in variant-id order (checkout, payment confirmation, late-payment restore, deliver,
cancel, return receipt), so two such transactions cannot deadlock on each other's rows.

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
- A lot's unavailable units are the sum of `delta_unavailable` over its movements (no column).
  `expire` moves the lot's still-sellable units, capped at the level's `available`.
- If no lot is outside `minShelfLifeDays`, a paid order still commits from short-dated, then
  expired, lots and notes it on the movement (the money is already taken).
- `return_restock` / `return_damaged` go back into the lots the line was sold from
  (allocations), else the newest lot at that location, else a copy of the newest lot elsewhere.

### Reservations (BR-03)

- `jobs/reservations.ts` runs every minute under `pg_try_advisory_xact_lock`. A `pending`
  order older than `reservationMinutes` with no authorized or captured payment is voided
  (`status` cancelled, `paymentStatus` voided, open payments failed, order event
  `reservation_expired`) and its stock released, one savepoint per order. Orders are taken
  `FOR UPDATE SKIP LOCKED` and must still be `pending`, so a release happens once; checkout's
  own stale-order release locks the same rows.
- Late payment: `confirmOrderPaid` accepts a `voided` order that carries `reservation_expired`.
  It reopens the order, reserves again as far as stock allows (lines in variant-id order), records
  each line's missing units in `order_items.stock_short_qty`, commits only what it got, and writes
  `stock_shortfall` (`data.lines`: orderItemId, variantId, ordered, reserved, short) for staff, or
  `reservation_restored` when nothing was short. Either event's `data.prescriptionHold` is the
  order's own prescription hold (§4) at that moment, or null; it is never in the message, which
  customers can see.
- A line holds `quantity − stock_short_qty` units. Every later commit, release, restock and
  return of that line uses that figure, never `quantity`, so the short units are not taken
  from, or given back to, stock that was never reserved for the order.
- An order with any short units is held: both fulfilment routes and `POST /v1/admin/orders/:id/deliver`
  answer 409 `{ error: 'stock_shortfall', units }` (units = the order's total short). Staff either
  restock and reserve again, or cancel (cancel releases or restocks only the held units).
- `POST /v1/admin/orders/:id/stock-shortfall/reserve` (`order.ship`, no body) reserves the short
  units as far as stock allows now, in variant-id order, and commits them too when the order's
  stock is already committed (paid prepaid). → `{ ok: true, reserved, short }` (short = units still
  missing). Writes `stock_shortfall_reduced` or `stock_shortfall_resolved` when it reserved
  anything; audited as `order.reserve_shortfall`. 404 for an unknown order, 409 `order_not_open`
  for a cancelled order or one that holds no stock.
- Delivery: "mark delivered" (`/deliver`) and the tracking sync (`lib/tracking.ts`) lock the
  order row `FOR UPDATE` and re-read it, so COD stock is committed once whichever runs first;
  the later one changes nothing (`/deliver` answers `{ ok: true }`, a sync reports
  `unchanged`). A COD order whose stock is reserved (`pending` or `cod_pending`) commits its held
  units on delivery. `/deliver` on a cancelled order is 409 `order_cancelled`; a carrier scan of a
  cancelled order's parcel is recorded (delivery status and event) but never commits stock or
  changes its status or payment.
- `jobs/batch-expiry.ts` runs hourly the same way (200 lots per run).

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
`0 < available ≤ threshold`; out means `available ≤ 0`. Low and out are counted only for what is
on sale: active variants of products that are not archived (draft products count). The same rule
drives the stock list's `status=low|out` filter and totals and the dashboard's stock block, so the
dashboard's figures match the list its links open.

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
| GET `/v1/admin/inventory/batches/:id/orders` | inventory.recall | Recall: orders that received this lot |
| GET `/v1/admin/inventory/export` | inventory.read | CSV |
| POST `/v1/admin/inventory/import` | inventory.adjust | Bulk count or receive from parsed CSV rows |
| GET `/v1/admin/inventory/settings` | settings.read | Inventory settings |
| PUT `/v1/admin/inventory/settings` | inventory.settings | Inventory settings |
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
// q matches product title, option values or SKU. With locationId, every figure (rows, levels,
// nextExpiry, totals) is for that location only. totals cover every variant matching q,
// locationId and trackBatches across all pages; `status` narrows the rows but not the totals, so
// the low and out counts stay visible while one of them is selected.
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
  recentMovements: Movement[];    // newest first, 50; no cursor: older ones come from
                                  // GET /movements?variantId= read from the start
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
// Errors: batch_required, expiry_required, batch_expired, batch_dates_mismatch, location_inactive.
// A refusal about one line carries `line`: its 0-based index in `lines` as sent. Location
// refusals (location_inactive, location_not_found) are about the whole receipt and carry none.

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
// `row` is 1-based over `rows` as sent: row n is rows[n - 1]. The CSV header is never sent, so it
// is not counted; the admin maps row n back to the file line that row came from.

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

As implemented (beyond the shapes above):

- Errors are `{ error: code, ...details }`; 404 for `*_not_found`, 400 for input codes
  (`batch_required`, `expiry_required`, `batch_expired`, `batch_dates_mismatch`, `invalid_date`,
  `same_location`, `opening_batch_required`, `invalid_cursor`), else 409. A receive error about a
  line also carries `line` (0-based, see above). Further codes: `unavailable_stock` and `opening_batch_required`
  (PATCH variant, turning tracking on), `batch_number_taken` (PATCH batch), `batch_tracked`
  (product form stock on a tracked variant), `stock_changed` (product form stock, see below),
  `insufficient_committed`, `insufficient_on_hand`.
- PATCH batch body: `{ batchNumber?, mfgDate?, expiryDate?, supplier?, notes?, unitCostAmount? }`,
  no movement. Dates of an expired lot cannot change.
- Counting a lot to its current figure still writes a zero-delta `count` movement (the count is
  recorded). Opening lots created by turning tracking on write a zero-delta `count` per location.
- Product form stock (`PUT /v1/admin/products/:id/variants`, `routes/admin.ts`) is a change, not
  a figure to store. Each variant may carry `available` (what the form shows now) with
  `loadedAvailable` (the figure the form loaded). Absent `available` leaves stock alone; the admin
  sends the pair only for variants whose stock field was edited, so a save never overwrites sales,
  returns or receipts that moved stock while the form was open. The server applies
  `available − loadedAvailable` as one `adjust` at the default location. If that would take the
  variant's live available total below 0 it is refused, 409 `stock_changed`
  `{ variantId, available, loadedAvailable }` (`available` here is the live total). The variants
  save is one transaction, so any refusal leaves every variant as it was and saving again cannot
  apply a change twice. Stock changes are applied after the variant rows, in variant-id order.
  An existing variant sent with `available` but no `loadedAvailable` is 400
  `{ error: 'invalid', field: 'loadedAvailable', variantId }`. A new variant's `available` is its
  opening stock (`loadedAvailable` is taken as 0). A batch-tracked variant's stock moves only by lot:
  the admin omits `available` for one, and a change sent for one is 409 `batch_tracked` (equal
  figures are a no-op).
- `totals.expiringSoon` counts lots (quantity > 0, not expired, expiry within
  `expiryWarningDays`); `stockValueAmount` is Σ on_hand × cost.
- Recall (`batches/:id/orders`) also lists orders from lots with the same number for the same
  variant at other locations (a lot keeps its number when transferred).
- Export: one row per lot for batch-tracked variants (the level's figures split across lots),
  one row per level otherwise. CRLF line ends. `Content-Disposition: attachment;
  filename="inventory-<IST date>.csv"`, exposed to the admin's origin through CORS.
- Import: SKUs match trimmed and case-insensitive. Row errors (1-based `row`, header not counted) add
  `unknown_sku`, `ambiguous_sku`, `invalid_quantity`, `duplicate_row` (same SKU and lot twice);
  `applied` is 0 whenever anything is rolled back, dry run included.
- Import in the admin: before anything is sent, rows naming another location (when the file has a
  location column) and rows with a blank SKU are skipped. Blank-SKU rows are listed by file line as
  warnings that do not block the import (an export includes variants that have no SKU). A row for
  a batch-tracked variant needs a batch number, so an exported row with an empty batch for such a
  variant (one with no lots at that location) has to be filled in or deleted first.

## 3. Tax (BR-01, BR-02)

- `products.tax_rate_bps` overrides the store-wide GST rate in `settings.tax`. HSN stays on the
  variant. The API accepts 0–4000 bps (null = store rate); the product form offers 0, 3, 5, 12,
  18, 28 and 40%.
- A product's GST rate is the owner's call, like the store rate: creating a product with a
  non-null `taxRateBps`, or changing it on `PATCH /v1/admin/products/:id`, needs
  `settings.payment` on top of `product.create` / `product.update` (403 `forbidden`, audited as a
  denial, otherwise). The admin disables the GST select for other roles with a hint, and a
  duplicated product made by one of them starts on the store rate.
- At checkout each order line snapshots `hsn_code`, `tax_rate_bps`, `tax_amount` and its share of
  the order discount (`discount_amount`). The order's `tax_amount` is the sum of its lines. These
  are never recalculated.
- The maths is `computeLineTaxes` in `packages/core/src/tax.ts`, shared by the cart quote and
  checkout, so the quoted and charged amounts match:
  - The order discount is split across lines in proportion to their value (price × quantity),
    largest remainder, so the shares add up to the discount exactly.
  - Shipping, when charged, is split the same way by each line's discounted value and taxed at
    that line's rate (shipping goes with the goods). A line's `tax_amount` includes the tax on its
    shipping share.
  - Tax is rounded per line, half up, to the paisa. Inclusive (`settings.tax.inclusive`):
    `amount × r / (10000 + r)` is inside the price. Exclusive: `amount × r / 10000` is added, and
    the order total includes it.
- The quote's `totals.lineTaxes` lists, per cart line, `{ taxRateBps, discountAmount,
  shippingAmount, taxableAmount, taxAmount }`.
- Whether an order's GST was added on top is read from the order's own totals, not today's
  setting: `taxAddedToTotal` (`packages/core/src/tax.ts`) is true when `tax_amount > 0` and
  `total = subtotal − discount + shipping + tax`. (Inclusive totals leave the tax out, so the two
  cannot both hold.) Returns (§6) and the order confirmation email use it: an exclusive order's
  email shows a separate GST row before the total; an inclusive one says the total includes GST.

## 4. Prescriptions (COM-09)

The admin page and customer uploads also need the `prescriptions` feature flag (`feature-flags.md`).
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
| GET/PUT `/v1/admin/prescriptions/settings` | settings.read / settings.payment | Mode and validity (changing them is owner only) |

Checkout and fulfilment:

- `POST /v1/checkout/quote` returns `prescriptionMode`: `'upload' | 'approved' | null` (null when
  the gate is off or no line needs one). Cart lines carry `rxRequired`.
- `POST /v1/checkout` takes `prescriptionId`. Prescriptions belong to an account, so the buyer must
  be signed in. Errors (422): `prescription_required` `{ mode, signInRequired, items }` and
  `prescription_invalid` `{ mode, reason, items? }`, where `reason` is `not_found` (missing or not
  the buyer's), `rejected`, `expired`, `not_approved` (pending, in `approved` mode) or `in_use`.
- Checkout records the link both ways: `orders.prescription_id` (the order's own prescription,
  set once, `ON DELETE SET NULL`) and `prescriptions.order_id` (the latest order that used it). A
  pending prescription attached to an order that is not cancelled or voided cannot be used for
  another order (`in_use`); the check looks at every order whose `prescription_id` is that
  prescription, as well as the one `prescriptions.order_id` names. An approved one can be reused
  until it expires (`order_id` then points at the latest order).
- The hold follows `orders.prescription_id`, so reusing a prescription for a later order does not
  release or move an earlier order's hold. An order whose prescription is not approved is held,
  whatever the mode is now.
- Fulfilment holds: `POST /v1/admin/orders/:id/fulfillment` and `/fulfillment/carrier` (legacy alias
  `/fulfillment/delhivery`) answer
  409 `{ error, units }` with `error` one of `prescription_rejected`, `stock_shortfall` (§1) or
  `prescription_pending`, in that order of precedence; `units` is the order's short units (0 for
  a prescription hold). `GET /v1/admin/orders/:id` returns the same object, or null, as
  `fulfilmentHold`, and the admin shows it above the order with the action that clears it.
- A late payment that revives an expired order (§1) re-checks the order's own prescription and
  records the result in the event's `data.prescriptionHold`; the hold itself is read live, so it
  applies whatever that check found.
- Owner only (`settings.payment`): changing the prescription settings, and turning `rx_required`
  off on a product (`PATCH /v1/admin/products/:id`; turning it on needs only `product.update`).
  The admin disables these controls for other roles, with a hint.

Customer shapes:

```ts
// POST /v1/prescriptions/upload-url { contentType: 'application/pdf' | 'image/jpeg' | 'image/png' | 'image/webp'; sizeBytes? }
// → { path, signedUrl, token, maxBytes, allowedTypes }   path = '<userId>/<uuid>.<ext>', chosen by the server
// POST /v1/prescriptions { path } → 201 CustomerPrescription & { usable }
//   Errors: invalid_path (not the caller's folder), file_missing, file_too_large, file_type_mismatch,
//   already_registered (409), prescriptions_disabled (409 while the mode is off)
// GET /v1/prescriptions → { mode, items: Array<CustomerPrescription & { orderNumber: string | null; usable: boolean }> }
type CustomerPrescription = {
  id: string; status: 'pending' | 'approved' | 'rejected'; mimeType: string; sizeBytes: number | null;
  createdAt: string; reviewedAt: string | null; validUntil: string | null;
  rejectionReason: string | null; orderId: string | null;
};
```

Staff shapes: the queue is `GET /v1/admin/prescriptions?status=pending|approved|rejected|all&cursor=&limit=`
→ `{ items, nextCursor, counts: { pending, approved, rejected } }`, pending oldest first, the rest
newest first. A decision can be changed (approve a rejected one, revoke an approval; 409
`already_approved` / `already_rejected` for no change), and each one is audited with what it
replaced. `validUntil` defaults to today (IST) plus `validityDays` and must fall between today and
two years ahead. The rejection reason (1–200 characters) is shown to the customer.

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
  // Only for a store that takes bookings (the `appointments` or `whatsapp_bot` flag on); otherwise null.
  appointments: null | {
    requests: number; previousRequests: number;   // appointments rows created in the period / the one before
    byKind: { appointment: number; enquiry: number; callback: number };
    bySource: { website: number; chatbot: number; whatsapp: number };
    outcomes: { new: number; confirmed: number; completed: number; noShow: number; cancelled: number }; // current status of the period's requests
    response: { actioned: number; within24h: number; medianHours: number | null }; // first staff action on the period's requests
    heardFrom: Array<{ answer: string; count: number }>;      // "How did you hear about us", top 6
    waiting: { count: number; oldestHours: number | null };   // status new, as of now
    upcoming: { total: number; byLocation: Array<{ location: string; count: number }> }; // confirmed, next 7 days, as of now
  };
};
```

Sessions and traffic come from PostHog and are not part of this endpoint. Figures must match
the database within 1%.

`appointments` dates a request by `created_at` and reads its *current* status, so "what happened to
this period's requests" is the same whenever the page is opened; a request confirmed last week and
completed today counts as completed. The dashboard derives its rates from the counts: confirmed =
(confirmed + completed + noShow) ÷ requests; no-show = noShow ÷ (completed + noShow). `response`
takes the first `audit_log` row with `entity = 'appointment'` for each request as staff's first
action (the admin PATCH writes one for any change: status, time, note or assignment) and measures
from `created_at` to it; `medianHours` is null until any request of the period has been acted on.
`upcoming.byLocation` is capped at 8 clinics; `total` counts them all. The dashboard's "to do"
tile links `waiting.count` to `/appointments`, which opens on its "New" filter.

`stock` uses the §1 low/out rule (active variants of products that are not archived) and the
batch states of `GET /inventory/batches`. The admin dashboard links each figure to the list
holding the same set: `/inventory?status=low|out` and `/inventory/batches?state=expiring|expired`
(both pages read those parameters on load).

## 6. Returns and payments

- A return's refund is priced from the order line's checkout snapshots, never from client input
  (`returnLineRefund`, `lib/returns.ts`). The line's value is `total_amount − discount_amount`
  (price × quantity less its share of the order discount), plus, when the order added GST on top
  (§3 `taxAddedToTotal`), the GST on those goods at the line's `tax_rate_bps`, capped at its
  `tax_amount`. Shipping is not refunded, so neither is the GST on the line's shipping share.
  Each unit refunds `floor(value / quantity)`; the unit that completes the line also takes the
  remainder, so returning all of a line, in one return or several, refunds exactly its value. A
  line can be returned up to the units it held (`quantity − stock_short_qty`, §1) less earlier
  returns.
- Return requests accept up to 5 photos (`return_requests.photos`), uploaded to the private
  `return-photos` bucket through signed upload URLs; staff view them through signed URLs.
- Nightly payment reconciliation compares the gateway's captured payments and refunds for the
  previous IST day with the `payments` and `refunds` tables and reports every difference
  (`GET /v1/admin/reconciliation?date=`, permission `report.read`).

### Return photos (customer, signed in)

`POST /v1/orders/:id/returns/photos` `{ contentType: 'image/jpeg'|'image/png'|'image/webp'|'image/heic', sizeBytes? }`
→ 201 `{ path, signedUrl, token, maxBytes, maxPhotos, allowedTypes }`. Only for the caller's own
order while it is returnable (422 with the eligibility reason otherwise); 20 per 10 minutes per
customer. The server picks `path` (`<userId>/<orderId>/<uuid>.<ext>`); the browser uploads the
file to `signedUrl` (or `uploadToSignedUrl(path, token, file)`), then sends the paths as
`photos: string[]` (max 5) on `POST /v1/orders/:id/returns`. Each path must be the caller's, for
that order, present in storage, ≤ 8 MB and of the type its extension says: otherwise 422
`invalid_photo | photo_missing | photo_too_large | photo_type_mismatch` (503 `storage_unavailable`).
Returns carry `photoUrls: { path, url }[]`, signed for 5 minutes (the customer's view signs only
their own folder).

### Reconciliation

`GET /v1/admin/reconciliation?date=YYYY-MM-DD` (default yesterday; up to yesterday, 366 days
back) returns the stored report, or runs one when none is stored. `POST
/v1/admin/reconciliation/run { date }` runs it again and replaces the stored report (audited as
`reconciliation.run`). Both `report.read`. Stored in `settings` under `reconciliation:<date>`.
409 `reconciliation_running`, 502 `gateway_error`, 400 `invalid_date`.

```ts
type ReconciliationResponse = { date: string; configured: boolean; report: ReconciliationReport | null };
type ReconciliationReport = {
  date: string; from: string; to: string; generatedAt: string;  // window is IST midnight–midnight
  gateway: Totals; database: Totals;                            // Totals: { payments, capturedAmount, refunds, refundedAmount }
  counts: Record<DifferenceKind, number>; totalDifferences: number;
  differences: Difference[]; truncated: boolean;                // at most 500 stored
};
type DifferenceKind =
  | 'missing_in_db' | 'missing_at_gateway' | 'amount_mismatch' | 'status_mismatch'
  | 'refund_missing_in_db' | 'refund_missing_at_gateway' | 'refund_amount_mismatch' | 'refund_status_mismatch';
type Difference = {
  kind: DifferenceKind; paymentId: string | null; refundId: string | null; gatewayOrderId: string | null;
  orderId: string | null; orderNumber: string | null; gatewayAmount: number | null; dbAmount: number | null;
  gatewayStatus: string | null; dbStatus: string | null; note: string | null;
};
```
