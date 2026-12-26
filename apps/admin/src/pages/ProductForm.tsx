import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Copy, Plus, X } from 'lucide-react';
import { WHOLE_NUMBER_RE, checkHsn, checkRupees, checkSku, checkWholeNumber, paiseFromRupees, slugify } from '@store/core';
import type { AdminCollection, AdminVariant, MediaItem, ProductOptions } from '../lib/api';
import { fieldAttrs, requiredText, flag, unflag } from '../lib/field-attrs';
import {
  useCollections,
  useCreateCollection,
  useProduct,
  useProductOptions,
  useProducts,
  useSaveProduct,
  useSettings,
} from '../lib/queries';
import { usePrescriptionSettings } from '../lib/prescriptions-api';
import { useAuth } from '../lib/auth';
import SwatchSelect from '../components/SwatchSelect';
import MultiOptionSelect from '../components/MultiOptionSelect';
import MetafieldSelect from '../components/MetafieldSelect';
import MediaManager from '../components/MediaManager';
import RichTextEditor from '../components/RichTextEditor';
import TagInput from '../components/TagInput';
import CollectionPicker from '../components/CollectionPicker';
import { BlockSkeleton } from '../components/Skeleton';
import BackLink from '../components/BackLink';
import { BRAND_NAME } from '../lib/brand';

/** Distinct, non-empty variant option values in first-seen order (for the derived attribute chips). */
const distinct = (xs: string[]) => Array.from(new Set(xs.map((x) => x.trim()).filter(Boolean)));

/** Paise as the rupees a money field shows: exact, with a whole-rupee amount shown without ".00". */
const rupeesText = (paise: number) => (paise / 100).toFixed(2).replace(/\.00$/, '');

/** Limits the API applies to a variant (apps/api/src/routes/admin.ts, variantInput). */
const WEIGHT_MAX_G = 50_000;
const DIMENSION_MAX_CM = 200;
const COST_MAX_PAISE = 1_000_000_000;
const LOW_STOCK_MAX = 1_000_000;

/** Per-cell messages for one variant row, keyed by the cell's field. */
type RowErrors = Partial<Record<'price' | 'compareAt' | 'cost' | 'sku' | 'available', string>>;

/**
 * One variant, minus the axis 2/3 values it shares with its group. A product's variants are the
 * cross-product of axis 2 (e.g. colour) × axis 1 (e.g. size), so the editor groups them by axes 2+3 and
 * lets each group pick a whole axis-1 run at once instead of repeating the group on every row.
 * Internal field names are historical: `size` = option1, `colour` = option2, `fabric` = option3.
 */
interface VRow {
  id?: string;
  size: string; // option1
  price: string; // rupees
  compareAt: string; // MRP rupees ('' = none)
  sku: string;
  available: string; // stock
  isActive: boolean;
  cost: string; // rupees ('' = not recorded)
  /** Null uses the store default; the product-level field writes every row when edited. */
  lowStockThreshold: number | null;
  /** Stock moves only by batch, on the inventory page; the form shows it read-only. */
  trackBatches: boolean;
  /** Stock as loaded, shown read-only for a batch-tracked variant (which sends no figure). */
  loadedAvailable: number | null;
  /** The stock field was typed in: only then is a figure sent, as a change from `loadedAvailable`. */
  stockEdited: boolean;
}

/** One axis 2 + axis 3 pairing, and its per-axis-1 variants. */
interface VGroup {
  key: string;
  colour: string; // option2
  fabric: string; // option3
  rows: VRow[];
}

type Status = 'draft' | 'active' | 'archived';

// Groups have no server identity of their own, so React keys come from a local counter.
let groupSeq = 0;
const newKey = () => `g${++groupSeq}`;

const DEFAULT_PRICE = '999';
const DEFAULT_STOCK = '10';

/** Pre-filled axis values for a new product, from the profile (option1, option2, option3). */
type AxisDefaults = [string, string, string];
const NO_DEFAULTS: AxisDefaults = ['', '', ''];

/**
 * A newly ticked axis-1 value. Price, MRP, cost, low-stock alert and batch tracking carry over from
 * a sibling; stock and SKU never do. Without a sibling, batch tracking follows the catalogue profile.
 */
const emptyRow = (size: string, proto?: VRow, trackDefault = false): VRow => {
  const trackBatches = proto?.trackBatches ?? trackDefault;
  return {
    size,
    price: proto?.price ?? DEFAULT_PRICE,
    compareAt: proto?.compareAt ?? '',
    // A SKU identifies exactly one variant, so a new size always starts without one.
    sku: '',
    // A batch-tracked variant gets its stock by receiving a batch, never from this form.
    available: trackBatches ? '0' : DEFAULT_STOCK,
    isActive: true,
    cost: proto?.cost ?? '',
    lowStockThreshold: proto?.lowStockThreshold ?? null,
    trackBatches,
    loadedAvailable: null,
    stockEdited: false,
  };
};

/** The single group a brand-new product starts from (profile defaults, or blank). */
const firstGroup = (d: AxisDefaults = NO_DEFAULTS, trackDefault = false): VGroup => ({
  key: newKey(),
  colour: d[1],
  fabric: d[2],
  rows: [emptyRow(d[0], undefined, trackDefault)],
});

/**
 * The next group. It inherits the previous group's axis-3 value, axis-1 run and price — the usual case
 * is "same product, new colour" — but axis 2 is left blank so it can't silently collide.
 */
const nextGroup = (proto?: VGroup, d: AxisDefaults = NO_DEFAULTS, trackDefault = false): VGroup => ({
  key: newKey(),
  colour: '',
  fabric: proto?.fabric ?? d[2],
  rows: (proto?.rows.length ? proto.rows.map((r) => r.size) : [d[0]]).map((s) =>
    emptyRow(s, proto?.rows[0], trackDefault),
  ),
});

/**
 * Case-insensitive lookup key for a combination of option values. Joined on NUL rather than a
 * space so that "Off White" + "" can't collide with "Off" + "White".
 */
const optionKey = (...parts: string[]) => parts.map((s) => s.trim().toLowerCase()).join('\0');

/** Group loaded variants by axis 2 + axis 3, preserving the order each pairing first appears in. */
function toGroups(vs: AdminVariant[], copy: boolean): VGroup[] {
  const out: VGroup[] = [];
  const byPair = new Map<string, VGroup>();
  for (const v of vs) {
    const colour = v.option2 || '';
    const fabric = v.option3 || '';
    // Grouped on the exact strings: if existing data spells a colour two ways, both stay visible
    // rather than being silently normalised, and findDuplicate flags the clash at save time.
    const pair = `${colour}\0${fabric}`;
    let g = byPair.get(pair);
    if (!g) {
      g = { key: newKey(), colour, fabric, rows: [] };
      byPair.set(pair, g);
      out.push(g);
    }
    g.rows.push({
      // Dropping the ids makes the save create fresh variants instead of moving the originals.
      id: copy ? undefined : v.id,
      size: v.option1 || '',
      // Shown exactly as stored: ₹999.50 stays 999.50, never rounded to a whole rupee.
      price: rupeesText(v.priceAmount),
      compareAt: v.compareAtAmount ? rupeesText(v.compareAtAmount) : '',
      sku: v.sku || '',
      // A copy is a new variant: a batch-tracked one starts empty and is stocked by receiving.
      available: copy && v.trackBatches ? '0' : String(v.available ?? 0),
      isActive: v.isActive,
      cost: v.costAmount != null ? rupeesText(v.costAmount) : '',
      lowStockThreshold: v.lowStockThreshold ?? null,
      trackBatches: !!v.trackBatches,
      loadedAvailable: copy ? null : (v.available ?? 0),
      stockEdited: false,
    });
  }
  return out.length ? out : [firstGroup()];
}

/**
 * Nothing stops two groups from naming the same axis values, which would submit colliding
 * variants. Returns the first clashing combination for the error message, or null if clean.
 */
function findDuplicate(gs: VGroup[]): string | null {
  const seen = new Set<string>();
  for (const g of gs) {
    for (const r of g.rows) {
      const parts = [g.colour, g.fabric, r.size];
      const key = optionKey(...parts);
      if (seen.has(key)) return parts.filter(Boolean).join(' / ') || 'A variant';
      seen.add(key);
    }
  }
  return null;
}

/** Defaults for a blank product, from the store's catalogue profile (neutral until it loads). */
const blankFrom = (d?: ProductOptions['defaults']) => ({
  type: d?.productType ?? '',
  vendor: BRAND_NAME,
  weightGrams: String(d?.weightGrams ?? 500),
  lengthCm: String(d?.parcelCm?.[0] ?? 20),
  breadthCm: String(d?.parcelCm?.[1] ?? 15),
  heightCm: String(d?.parcelCm?.[2] ?? 10),
});
const BLANK = blankFrom();

/** GST rates offered for a product, in basis points. The store rate is the empty choice. */
const GST_CHOICES = [0, 300, 500, 1200, 1800, 2800, 4000];

/** The value every item shares, 'mixed' when they differ, undefined for none. */
function shared<T>(xs: T[]): T | 'mixed' | undefined {
  if (!xs.length) return undefined;
  return xs.every((x) => x === xs[0]) ? xs[0] : 'mixed';
}

/** Save errors the API answers with a code, as sentences (store-operations §1–2). */
const SAVE_ERRORS: Record<string, string> = {
  opening_batch_required:
    'A variant already has units on hand, so batch tracking cannot be switched on here. Use Manage stock on that variant: its units on hand become an opening batch.',
  batches_hold_stock:
    'A variant still has units in batches, so batch tracking cannot be switched off until those batches are empty.',
  batch_tracked:
    'Stock for a batch-tracked variant changes only by receiving or adjusting a batch, from Manage stock.',
  stock_changed:
    'Orders took stock from a variant while this page was open, so the change you typed would take it below zero. Reload the page and enter the stock again.',
  forbidden:
    "Only the store owner can change a product's GST rate or turn off prescription-only. Nothing was saved.",
};

function saveErrorMessage(e: unknown): string {
  const m = /^\d{3}:\s*([\s\S]*)$/.exec(e instanceof Error ? e.message : String(e));
  try {
    const code = (JSON.parse(m?.[1] ?? '') as { error?: unknown }).error;
    if (typeof code === 'string' && SAVE_ERRORS[code]) return SAVE_ERRORS[code]!;
  } catch {
    // not a JSON error body
  }
  return String(e);
}

export default function ProductForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  // `?from=<id>` prefills a brand-new product from an existing one, so a near-identical listing
  // (next variant group) is a few edits rather than a whole form.
  const copyFrom = params.get('from');
  const editing = !!id;
  const duplicating = !editing && !!copyFrom;
  const mode = editing ? 'edit' : duplicating ? 'duplicate' : 'new';
  const nav = useNavigate();

  const {
    data: product,
    isLoading: loading,
    error: loadError,
  } = useProduct(id ?? copyFrom ?? undefined);
  const { data: allProducts = [] } = useProducts();
  const { data: fetchedOpts } = useProductOptions();
  const { data: collections = [] } = useCollections<AdminCollection[]>();
  const { data: storeSettings } = useSettings();
  const { data: rxSettings } = usePrescriptionSettings();
  const saveProduct = useSaveProduct(id);
  const createCollection = useCreateCollection();
  // A product's GST rate and lifting its prescription requirement are owner decisions
  // (settings.payment on the API).
  const { role } = useAuth();
  const isOwner = role === 'owner';

  const [title, setTitle] = useState('');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [type, setType] = useState(BLANK.type);
  const [vendor, setVendor] = useState(BLANK.vendor);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Status>('draft');
  const [groups, setGroups] = useState<VGroup[]>([firstGroup()]);
  const [metafields, setMetafields] = useState<Record<string, string[]>>({});
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  // GST rate in basis points as a string; '' uses the store rate.
  const [taxRate, setTaxRate] = useState('');
  const [rxRequired, setRxRequired] = useState(false);
  const [opts, setOpts] = useState<ProductOptions | null>(null);
  const [err, setErr] = useState('');
  // Messages from the checks that run on save for the variant cells, keyed by group + axis-1 value
  // (which identifies a row). Cells are not `.field`s, so the form renders these itself; product-level
  // fields get theirs through `flag` and lib/inline-validation. A message clears when its cell is edited.
  const [rowErrors, setRowErrors] = useState<Record<string, RowErrors>>({});
  // The store's option axes (names, suggestions). Until the profile loads, a single neutral axis.
  const axes = opts?.axes ?? [{ name: 'Option', swatch: false, defaultValue: '', values: [] as string[] }];
  const A1 = axes[0]!.name;
  const A2 = axes[1]?.name;
  const A3 = axes[2]?.name;
  const lc = (x: string) => x.toLowerCase();
  const axisDefaults: AxisDefaults = [axes[0]?.defaultValue ?? '', axes[1]?.defaultValue ?? '', axes[2]?.defaultValue ?? ''];
  const blank = blankFrom(fetchedOpts?.defaults);
  // Batch and expiry tracking for new variants, from the store's catalogue profile.
  const trackDefault = !!fetchedOpts?.defaults.trackBatches;
  // Shipping/customs — one set per product, applied to all of its variants.
  const [weightGrams, setWeightGrams] = useState(BLANK.weightGrams);
  const [lengthCm, setLengthCm] = useState(BLANK.lengthCm);
  const [breadthCm, setBreadthCm] = useState(BLANK.breadthCm);
  const [heightCm, setHeightCm] = useState(BLANK.heightCm);
  const [hsnCode, setHsnCode] = useState('');

  // Suggestion lists are locally augmented as you type a new value, so seed once and let
  // local edits take over from there — re-seeding on a background refetch would drop them.
  useEffect(() => {
    if (fetchedOpts && !opts) setOpts(fetchedOpts);
  }, [fetchedOpts, opts]);

  function resetBlank() {
    setTitle('');
    setHandle('');
    setHandleTouched(false);
    setType(blank.type);
    setVendor(blank.vendor);
    setCategory('');
    setDescription('');
    setStatus('draft');
    setGroups([firstGroup(axisDefaults, trackDefault)]);
    setTaxRate('');
    setRxRequired(false);
    setMetafields({});
    setMedia([]);
    setTags([]);
    setCollectionIds([]);
    setWeightGrams(blank.weightGrams);
    setLengthCm(blank.lengthCm);
    setBreadthCm(blank.breadthCm);
    setHeightCm(blank.heightCm);
    setHsnCode('');
    setErr('');
    setRowErrors({});
  }

  // Seed the form once per (mode, source product) — NOT on every background refetch, or an
  // in-progress edit (e.g. after the window regains focus) would get silently overwritten
  // mid-typing. Mode is part of the key because /products/:id and /products/new render the same
  // element, so React keeps this instance mounted across that navigation — the previous screen's
  // state has to be cleared here rather than by a remount.
  // A new product also waits for the profile, so its defaults (axis values, parcel size) are known.
  const seedKey = `${mode}:${product?.id ?? ''}:${mode === 'new' && fetchedOpts ? 'ready' : ''}`;
  // Bumped after every seed, so the unsaved-changes baseline is taken once the seeded values render.
  const [seedTick, setSeedTick] = useState(0);
  function seed() {
    if (mode === 'new') {
      if (fetchedOpts) {
        resetBlank();
        setSeedTick((t) => t + 1);
      }
      return;
    }
    if (!product) return;
    const copy = mode === 'duplicate';
    setTitle(copy ? `${product.title} (Copy)` : product.title);
    setHandle(copy ? '' : product.handle);
    // A copy's handle stays untouched so it keeps tracking the title as you rename it.
    setHandleTouched(!copy);
    setType(product.productType || '');
    setVendor(product.vendor || blank.vendor);
    setCategory(product.category || '');
    setDescription(product.description || '');
    // A copy is never ready to go live as-is, so it always starts as a draft.
    setStatus(copy ? 'draft' : product.status);
    setGroups(toGroups(product.variants, copy));
    setTaxRate(product.taxRateBps == null ? '' : String(product.taxRateBps));
    setRxRequired(!!product.rxRequired);
    const first = product.variants[0];
    if (first) {
      setWeightGrams(String(first.weightGrams ?? BLANK.weightGrams));
      setLengthCm(String(first.lengthCm ?? BLANK.lengthCm));
      setBreadthCm(String(first.breadthCm ?? BLANK.breadthCm));
      setHeightCm(String(first.heightCm ?? BLANK.heightCm));
      setHsnCode(first.hsnCode ?? '');
    }
    setMetafields(product.metafields ?? {});
    // Media rows hold absolute URLs, so a copy points at the same uploaded files — no re-upload.
    setMedia(product.media ?? []);
    setTags(product.tags ?? []);
    setCollectionIds(product.collectionIds ?? []);
    setErr('');
    setRowErrors({});
    setSeedTick((t) => t + 1);
  }
  useEffect(() => {
    seed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey]);

  // Handles are globally unique, so an auto-derived one is suffixed until it's free — otherwise
  // duplicating the same product twice would only fail at save time with a 409.
  const takenHandles = useMemo(
    () => new Set(allProducts.filter((p) => p.id !== id).map((p) => p.handle)),
    [allProducts, id],
  );
  const derivedHandle = useMemo(() => {
    const base = slugify(title);
    if (!base || !takenHandles.has(base)) return base;
    let n = 2;
    while (takenHandles.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }, [title, takenHandles]);

  const effectiveHandle = handleTouched ? handle : derivedHandle;

  // Unsaved changes: everything the save sends, compared with what was seeded. The handle is
  // compared as typed (not as derived), so the product list loading late can't flag a change.
  const snapshot = JSON.stringify([
    title, handle, handleTouched, type, vendor, category, description, status,
    groups.map((g) => [g.colour, g.fabric, g.rows]),
    metafields, media, tags, collectionIds, taxRate, rxRequired,
    weightGrams, lengthCm, breadthCm, heightCm, hsnCode,
  ]);
  const [baseline, setBaseline] = useState<string | null>(null);
  useEffect(() => {
    if (seedTick) setBaseline(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedTick]);
  const dirty = baseline !== null && baseline !== snapshot;

  const setGroupField = (gi: number, patch: Partial<Omit<VGroup, 'rows' | 'key'>>) =>
    setGroups((gs) => gs.map((g, j) => (j === gi ? { ...g, ...patch } : g)));

  const setRow = (gi: number, ri: number, patch: Partial<VRow>) =>
    setGroups((gs) =>
      gs.map((g, j) =>
        j === gi ? { ...g, rows: g.rows.map((r, k) => (k === ri ? { ...r, ...patch } : r)) } : g,
      ),
    );

  // A row is known by its group and axis-1 value, which stay put while the cells are edited.
  const rowKey = (g: VGroup, r: VRow) => `${g.key}\0${r.size}`;
  const clearRowError = (key: string, field: keyof RowErrors) =>
    setRowErrors((all) => {
      if (!all[key]?.[field]) return all;
      const { [field]: _gone, ...rest } = all[key]!;
      return { ...all, [key]: rest };
    });

  // Reconcile a group's rows to the ticked size set: kept sizes hold on to their stock, SKU and id,
  // newly ticked ones are seeded from a sibling, and unticked ones fall away.
  const setSizes = (gi: number, sizes: string[]) =>
    setGroups((gs) =>
      gs.map((g, j) => {
        if (j !== gi) return g;
        const kept = new Map(g.rows.map((r) => [r.size, r]));
        return { ...g, rows: sizes.map((s) => kept.get(s) ?? emptyRow(s, g.rows[0], trackDefault)) };
      }),
    );

  // Persist a newly-typed value into the shared list for its axis so it appears on every row at once.
  // Axis 1 keeps curated order (S, M, L…), so a new custom value is appended rather than sorted.
  const addAxisValue = (axis: number, v: string) =>
    setOpts((o) =>
      o
        ? {
            ...o,
            axes: o.axes.map((a, i) =>
              i === axis
                ? { ...a, values: axis === 0 ? Array.from(new Set([...a.values, v])) : Array.from(new Set([...a.values, v])).sort((x, y) => x.localeCompare(y)) }
                : a,
            ),
          }
        : o,
    );
  const addColour = (c: string) => addAxisValue(1, c);
  const addSize = (v: string) => addAxisValue(0, v);
  const addGroup = () =>
    setGroups((gs) => [...gs, nextGroup(gs[gs.length - 1], axisDefaults, trackDefault)]);

  // Low-stock alert and batch tracking are stored per variant but edited once for the product:
  // the field shows the value every variant shares, and editing it writes every variant.
  const allRows = groups.flatMap((g) => g.rows);
  const lowStockShared = shared(allRows.map((r) => r.lowStockThreshold));
  const trackShared = shared(allRows.map((r) => r.trackBatches));
  const setAllRows = (patch: (r: VRow) => Partial<VRow>) =>
    setGroups((gs) => gs.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, ...patch(r) })) })));
  // Digits only: a keystroke that isn't one is dropped rather than coerced to 0.
  const setLowStockAll = (v: string) => {
    const text = v.trim();
    if (text && !WHOLE_NUMBER_RE.test(text)) return;
    setAllRows(() => ({ lowStockThreshold: text === '' ? null : Number(text) }));
  };
  // A new variant switched to batch tracking starts at 0: its stock arrives by receiving a batch.
  const setTrackAll = (on: boolean) =>
    setAllRows((r) => ({ trackBatches: on, ...(on && r.loadedAvailable == null ? { available: '0' } : {}) }));
  const gstChoices =
    taxRate !== '' && !GST_CHOICES.includes(Number(taxRate)) ? [...GST_CHOICES, Number(taxRate)] : GST_CHOICES;
  // Only the owner sets a product's own rate: a manager's new product (or copy) uses the store
  // rate, and an existing product keeps the rate it has.
  const effectiveTaxRate = isOwner || editing ? taxRate : '';
  const taxNotCopied = duplicating && !isOwner && taxRate !== '';
  // Prescription-only can be turned on by anyone who edits products, but off only by the owner.
  const rxLocked = !isOwner && editing && !!product?.rxRequired && rxRequired;

  // Dropping a saved variant isn't cosmetic — the save deletes it, releases its stock and unlinks
  // it from past orders — so anything already persisted asks first. Unsaved rows go quietly.
  const confirmDropSize = (gi: number, size: string) => {
    const g = groups[gi];
    if (!g?.rows.find((r) => r.size === size)?.id) return true;
    return confirm(
      `Remove ${[g.colour, size].filter(Boolean).join(' / ') || 'this variant'}? Saving will delete this variant ` +
        `along with its stock, and unlink it from past orders.`,
    );
  };

  const dropSize = (gi: number, size: string) => {
    if (!confirmDropSize(gi, size)) return;
    setGroups((gs) =>
      gs.map((g, j) => (j === gi ? { ...g, rows: g.rows.filter((r) => r.size !== size) } : g)),
    );
  };

  const rmGroup = (gi: number) => {
    const g = groups[gi];
    if (!g) return;
    const saved = g.rows.filter((r) => r.id).length;
    if (
      saved &&
      !confirm(
        `Remove ${g.colour || `this ${A2 ? lc(A2) : 'group'}`}? Saving will delete ${saved} variant${saved > 1 ? 's' : ''} ` +
          `along with their stock, and unlink them from past orders.`,
      )
    )
      return;
    setGroups((gs) => (gs.length > 1 ? gs.filter((_, j) => j !== gi) : gs));
  };

  const setMf = (key: string, vals: string[]) => setMetafields((m) => ({ ...m, [key]: vals }));

  // Create a collection inline and select it.
  const createCollectionInline = async (titleStr: string): Promise<AdminCollection> => {
    const c = await createCollection.mutateAsync(titleStr);
    return c;
  };

  // Option values aren't entered twice — they're derived read-only from the variants.
  const derivedSizes = useMemo(
    () => distinct(groups.flatMap((g) => g.rows.map((r) => r.size))),
    [groups],
  );
  const derivedColours = useMemo(() => distinct(groups.map((g) => g.colour)), [groups]);
  const derivedFabrics = useMemo(() => distinct(groups.map((g) => g.fabric)), [groups]);

  // A group offers the shared size list plus any size already on its rows, so a size retired from
  // the catalogue still shows as ticked on the products that carry it.
  const sizeOptions = (g: VGroup) => distinct([...(opts?.axes[0]?.values ?? []), ...g.rows.map((r) => r.size)]);

  // Image groups: every current axis-2 value, plus any value that still has images attached. A store
  // with no axis 2 has one group (blank key) holding all of the product's images.
  const mediaColours = useMemo(() => {
    if (!A2) return [''];
    return distinct([...derivedColours, ...media.map((m) => m.color ?? '')]);
  }, [A2, derivedColours, media]);

  function toPayloadVariants() {
    const num = (s: string) => (s.trim() ? Number(s) : null);
    // Groups are an editing convenience only — the wire format stays one flat variant per size.
    // Every amount was checked by `validate` before this runs, so the parses below cannot be null.
    return groups.flatMap((g) =>
      g.rows.map((r) => ({
        id: r.id,
        option1: r.size || null,
        option2: g.colour || null,
        option3: g.fabric || null,
        priceAmount: paiseFromRupees(r.price) ?? 0,
        compareAtAmount: r.compareAt.trim() ? paiseFromRupees(r.compareAt) : null,
        sku: r.sku.trim() || null,
        // Stock is sent as a change: an existing variant's figure only when the field was typed in,
        // with the figure it loaded, so orders taken while the form was open stay taken. A new
        // variant sends its opening stock. A batch-tracked variant's stock moves only by batch.
        ...(r.trackBatches
          ? {}
          : r.id && r.loadedAvailable != null
            ? r.stockEdited
              ? { available: Number(r.available) || 0, loadedAvailable: r.loadedAvailable }
              : {}
            : { available: Number(r.available) || 0 }),
        isActive: r.isActive,
        costAmount: r.cost.trim() ? paiseFromRupees(r.cost) : null,
        lowStockThreshold: r.lowStockThreshold,
        trackBatches: r.trackBatches,
        // Variants of one product barely vary in packed size, so these are set per product and
        // written to every variant — enough for the carrier to bill volumetric weight correctly.
        weightGrams: num(weightGrams),
        lengthCm: num(lengthCm),
        breadthCm: num(breadthCm),
        heightCm: num(heightCm),
        hsnCode: hsnCode.trim() || null,
      })),
    );
  }

  /**
   * The shared rules (@store/core) applied to every typed value, plus the checks that need more than
   * one field: MRP against price, and a SKU used on two rows. Product-level fields are flagged on
   * their controls (shown by lib/inline-validation); the variant cells' messages are returned for
   * `rowErrors`, empty when every cell is fine.
   */
  function validate(form: HTMLFormElement): Record<string, RowErrors> {
    flag(form, 'weightGrams', checkWholeNumber(weightGrams, { required: false, min: 1, max: WEIGHT_MAX_G }));
    flag(form, 'lengthCm', checkWholeNumber(lengthCm, { required: false, min: 1, max: DIMENSION_MAX_CM }));
    flag(form, 'breadthCm', checkWholeNumber(breadthCm, { required: false, min: 1, max: DIMENSION_MAX_CM }));
    flag(form, 'heightCm', checkWholeNumber(heightCm, { required: false, min: 1, max: DIMENSION_MAX_CM }));
    flag(form, 'hsnCode', checkHsn(hsnCode));
    flag(
      form,
      'lowStock',
      typeof lowStockShared === 'number'
        ? checkWholeNumber(String(lowStockShared), { min: 0, max: LOW_STOCK_MAX })
        : null,
    );

    const rows: Record<string, RowErrors> = {};
    const skuRows = new Map<string, number>();
    for (const g of groups) {
      for (const r of g.rows) {
        const sku = r.sku.trim().toLowerCase();
        if (sku) skuRows.set(sku, (skuRows.get(sku) ?? 0) + 1);
      }
    }
    for (const g of groups) {
      for (const r of g.rows) {
        const cell: RowErrors = {};
        // Price is required: a blank must never be saved as ₹0.
        const price = checkRupees(r.price, { required: true });
        if (price) cell.price = price;
        const pricePaise = paiseFromRupees(r.price);
        const mrp = checkRupees(r.compareAt, { required: false });
        if (mrp) cell.compareAt = mrp;
        else if (r.compareAt.trim() && pricePaise !== null) {
          const mrpPaise = paiseFromRupees(r.compareAt) ?? 0;
          if (mrpPaise < pricePaise) cell.compareAt = 'MRP must be at least the price.';
        }
        const cost = checkRupees(r.cost, { required: false, maxPaise: COST_MAX_PAISE });
        if (cost) cell.cost = cost;
        const sku = checkSku(r.sku);
        if (sku) cell.sku = sku;
        else if (r.sku.trim() && (skuRows.get(r.sku.trim().toLowerCase()) ?? 0) > 1) {
          cell.sku = 'This SKU is already used by another variant.';
        }
        if (!r.trackBatches) {
          const stock = checkWholeNumber(r.available, { required: false, min: 0 });
          if (stock) cell.available = stock;
        }
        if (Object.keys(cell).length) rows[rowKey(g, r)] = cell;
      }
    }
    return rows;
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    const form = e.currentTarget;
    // The form is `noValidate`, so the rules are checked here: `validate` flags the script-side
    // problems, then checkValidity fires `invalid` on every broken control (native rule or flag),
    // which lib/inline-validation turns into the message under its `.field`. The variant cells are
    // not `.field`s and get theirs from `rowErrors`.
    const rows = validate(form);
    setRowErrors(rows);
    const nativeOk = form.checkValidity();
    if (!nativeOk || Object.keys(rows).length) {
      // After the messages render, move to the first control that has one.
      setTimeout(() => {
        form.querySelector<HTMLElement>('[aria-invalid="true"], input:invalid, select:invalid, textarea:invalid')?.focus();
      }, 0);
      return;
    }
    if (groups.every((g) => g.rows.length === 0)) {
      setErr(`Pick at least one ${lc(A1)}.`);
      return;
    }
    const dup = findDuplicate(groups);
    if (dup) {
      setErr(`${dup} is listed twice. Each combination of ${axes.map((a) => lc(a.name)).join(' + ')} can only exist once.`);
      return;
    }
    try {
      await saveProduct.mutateAsync({
        title: title.trim(),
        handle: slugify(effectiveHandle),
        description,
        productType: type,
        vendor,
        category,
        status,
        metafields,
        media,
        tags,
        collectionIds,
        taxRateBps: effectiveTaxRate === '' ? null : Number(effectiveTaxRate),
        rxRequired,
        variants: toPayloadVariants(),
      });
      nav('/');
    } catch (e2) {
      setErr(saveErrorMessage(e2));
    }
  }

  const saving = saveProduct.isPending;
  const heading = editing ? 'Edit product' : duplicating ? 'Duplicate product' : 'New product';
  const pageTitle = editing ? product?.title || heading : heading;

  // Side summary: what the variants add up to, as typed.
  const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
  const prices = allRows
    .map((r) => (paiseFromRupees(r.price) ?? 0) / 100)
    .filter((n) => Number.isFinite(n) && n > 0);
  const priceRange = prices.length
    ? Math.min(...prices) === Math.max(...prices)
      ? rupees(Math.min(...prices))
      : `${rupees(Math.min(...prices))} – ${rupees(Math.max(...prices))}`
    : '—';
  const stockTotal = allRows.reduce(
    (n, r) => n + (r.trackBatches ? (r.loadedAvailable ?? 0) : Number(r.available) || 0),
    0,
  );
  const activeCount = allRows.filter((r) => r.isActive).length;
  const STATUS_HINT: Record<Status, string> = {
    active: 'Visible on the storefront and can be bought.',
    draft: 'Hidden from the storefront until you set it active.',
    archived: 'Hidden from the storefront and from new orders. Order history is kept.',
  };

  if (loading) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">
            <BackLink to="/" label="Products" />
            <h1>{heading}</h1>
          </div>
        </div>
        <div className="pf-layout" aria-busy="true">
          <div className="pf-main">
            <BlockSkeleton lines={7} />
            <BlockSkeleton lines={4} />
          </div>
          <div className="pf-side">
            <BlockSkeleton lines={2} />
            <BlockSkeleton lines={3} />
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <div className="topbar-title">
          <BackLink to="/" label="Products" />
          <h1>
            {pageTitle}
            {editing && product && <span className={`badge ${product.status}`}>{product.status}</span>}
          </h1>
        </div>
        {/* `form` ties these to the <form> below, so the actions can sit up here in the sticky
            header while the submit button still submits it. */}
        <div className="topbar-actions">
          {dirty && (
            <span className="unsaved" role="status">
              Unsaved changes
            </span>
          )}
          {editing && (
            <Link className="btn btn-ghost" to={`/products/new?from=${id}`}>
              <Copy size={15} aria-hidden="true" />
              Duplicate
            </Link>
          )}
          <button type="button" className="btn" onClick={() => nav('/')}>
            Cancel
          </button>
          <button className="btn btn-primary" form="product-form" disabled={saving}>
            {saving && <span className="spin" aria-hidden="true" />}
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
          </button>
        </div>
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}
      {duplicating && product && (
        <p className="dup-note">
          Copied from <strong>{product.title}</strong>. Title, handle and status were reset —
          everything else, including prices, stock and SKUs, carried over. Nothing is saved until you
          create it.
        </p>
      )}

      {/* Shared option suggestions — render as native comboboxes (dropdown + free entry). */}
      <datalist id="dl-axis3">
        {(opts?.axes[2]?.values ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="dl-axis2">
        {(opts?.axes[1]?.values ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="dl-types">
        {(opts?.types ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="dl-categories">
        {(opts?.categories ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      <datalist id="dl-vendors">
        {(opts?.vendors ?? []).map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>

      {/* noValidate: `submit` runs the native checks itself so it can also show the variant-cell
          messages and focus the first problem, instead of the browser stopping at its first bubble. */}
      <form id="product-form" className="pf-layout" onSubmit={submit} noValidate>
        <div className="pf-main">
          <section className="card card-body" aria-labelledby="pf-details">
            <h3 id="pf-details" className="sr-only">
              Details
            </h3>
            <div className="field">
              <label htmlFor="pf-title">Title</label>
              <input
                id="pf-title"
                className="input"
                {...requiredText}
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pf-handle">Handle (URL)</label>
              <input
                id="pf-handle"
                className="input"
                {...fieldAttrs.slug}
                required
                value={effectiveHandle}
                onChange={(e) => {
                  setHandleTouched(true);
                  setHandle(e.target.value);
                }}
                onBlur={() => {
                  if (!handleTouched) return;
                  // Tidy what was typed into a real slug; an emptied field goes back to following the title.
                  const tidy = slugify(handle);
                  if (tidy) setHandle(tidy);
                  else setHandleTouched(false);
                }}
                disabled={editing}
                aria-describedby="pf-handle-hint"
              />
              <span id="pf-handle-hint" className="field-hint">
                {editing
                  ? 'Fixed once the product exists, so links to it keep working.'
                  : 'Filled in from the title. The web address of the product page.'}
              </span>
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Description</label>
              <RichTextEditor value={description} onChange={setDescription} />
            </div>
          </section>

          <section className="card card-body">
            <div className="card-head">
              <div>
                <h3>Media</h3>
                <p>
                  {A2 ? `Images for each ${lc(A2)}.` : 'Product images.'} Drag to reorder: the first
                  image is the main one.
                </p>
              </div>
            </div>
            <MediaManager colours={mediaColours} groupName={A2 ? lc(A2) : undefined} media={media} onChange={setMedia} />
          </section>

          <section className="card card-body pf-variants" style={{ overflow: 'visible' }}>
            <div className="card-head">
              <div>
                <h3>Variants &amp; stock</h3>
                <p>
                  {A2 ? `Each ${lc(A2)} carries its own ${lc(A1)} run.` : `Add each ${lc(A1)} you sell.`} Tick
                  values to add them, untick to remove.
                </p>
              </div>
              {A2 && (
                <button type="button" className="btn btn-sm" onClick={addGroup}>
                  <Plus size={15} aria-hidden="true" />
                  Add {lc(A2)}
                </button>
              )}
            </div>

            {groups.map((g, gi) => (
              <div className="vgroup" key={g.key}>
                <div className="vgroup-head">
                  {A2 && (
                    <div className="vfield">
                      <span className="vfield-label">{A2}</span>
                      {axes[1]?.swatch ? (
                        <SwatchSelect
                          value={g.colour}
                          options={opts?.axes[1]?.values ?? []}
                          onChange={(c) => setGroupField(gi, { colour: c })}
                          onAddOption={addColour}
                          placeholder={A2}
                        />
                      ) : (
                        <input
                          className="input"
                          list="dl-axis2"
                          aria-label={A2}
                          value={g.colour}
                          onChange={(e) => setGroupField(gi, { colour: e.target.value })}
                          placeholder={A2}
                        />
                      )}
                    </div>
                  )}
                  {A3 && (
                    <div className="vfield">
                      <span className="vfield-label">{A3}</span>
                      <input
                        className="input"
                        list="dl-axis3"
                        aria-label={A3}
                        value={g.fabric}
                        onChange={(e) => setGroupField(gi, { fabric: e.target.value })}
                        placeholder={A3}
                      />
                    </div>
                  )}
                  <div className="vfield vfield-sizes">
                    <span className="vfield-label">{A1}</span>
                    <MultiOptionSelect
                      value={g.rows.map((r) => r.size)}
                      options={sizeOptions(g)}
                      onChange={(sizes) => setSizes(gi, sizes)}
                      onAddOption={addSize}
                      onBeforeRemove={(s) => confirmDropSize(gi, s)}
                      placeholder={`Pick ${lc(A1)}`}
                      addLabel={`Add ${lc(A1)}`}
                    />
                  </div>
                  <button
                    type="button"
                    className="icon-btn danger vgroup-x"
                    onClick={() => rmGroup(gi)}
                    disabled={groups.length === 1}
                    aria-label={`Remove ${A2 ? lc(A2) : 'group'}`}
                    title={`Remove ${A2 ? lc(A2) : 'group'}`}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>

                {g.rows.length === 0 ? (
                  <p className="muted vgroup-empty">Pick at least one {lc(A1)}{A2 ? ` for this ${lc(A2)}` : ''}.</p>
                ) : (
                  <>
                    <div className="vtable-head" aria-hidden="true">
                      <div>{A1}</div>
                      <div>Price ₹</div>
                      <div>MRP ₹</div>
                      <div>Cost ₹</div>
                      <div>SKU</div>
                      <div>Stock</div>
                      <div>Active</div>
                      <div />
                    </div>
                    {g.rows.map((r, ri) => {
                      // Cells are not `.field`s, so their messages render here as `.err-inline` and the
                      // control points at its message; the cell itself carries `data-error` as well.
                      const key = rowKey(g, r);
                      const cellErrors = rowErrors[key] ?? {};
                      const cellId = `pf-v-${g.key}-${ri}`;
                      const invalid = (field: keyof RowErrors) =>
                        cellErrors[field]
                          ? { 'aria-invalid': true as const, 'aria-describedby': `${cellId}-${field}-err` }
                          : {};
                      const message = (field: keyof RowErrors) =>
                        cellErrors[field] ? (
                          <span id={`${cellId}-${field}-err`} className="err-inline">
                            {cellErrors[field]}
                          </span>
                        ) : null;
                      return (
                        <div className="vtable-row" key={r.id ?? `${g.key}-${r.size}`}>
                          <div className="vsize">{r.size || '—'}</div>
                          <label className="vcell" data-error={cellErrors.price}>
                            <span className="vcell-label">Price ₹</span>
                            <input
                              className="input"
                              {...fieldAttrs.rupees}
                              required
                              aria-label="Price"
                              value={r.price}
                              onChange={(e) => {
                                clearRowError(key, 'price');
                                setRow(gi, ri, { price: e.target.value });
                              }}
                              placeholder="949"
                              {...invalid('price')}
                            />
                            {message('price')}
                          </label>
                          <label className="vcell" data-error={cellErrors.compareAt}>
                            <span className="vcell-label">MRP ₹</span>
                            <input
                              className="input"
                              {...fieldAttrs.rupees}
                              aria-label="MRP"
                              value={r.compareAt}
                              onChange={(e) => {
                                clearRowError(key, 'compareAt');
                                setRow(gi, ri, { compareAt: e.target.value });
                              }}
                              placeholder="—"
                              {...invalid('compareAt')}
                            />
                            {message('compareAt')}
                          </label>
                          <label className="vcell" data-error={cellErrors.cost}>
                            <span className="vcell-label">Cost ₹</span>
                            <input
                              className="input"
                              {...fieldAttrs.rupees}
                              aria-label="Cost price"
                              title="What one unit costs you. Used for stock value and margin; never shown to customers."
                              value={r.cost}
                              onChange={(e) => {
                                clearRowError(key, 'cost');
                                setRow(gi, ri, { cost: e.target.value });
                              }}
                              placeholder="—"
                              {...invalid('cost')}
                            />
                            {message('cost')}
                          </label>
                          <label className="vcell" data-error={cellErrors.sku}>
                            <span className="vcell-label">SKU</span>
                            <input
                              className="input"
                              {...fieldAttrs.sku}
                              aria-label="SKU"
                              value={r.sku}
                              onChange={(e) => {
                                clearRowError(key, 'sku');
                                setRow(gi, ri, { sku: e.target.value });
                              }}
                              placeholder="SKU"
                              {...invalid('sku')}
                            />
                            {message('sku')}
                          </label>
                          {r.trackBatches ? (
                            // Batch-tracked: stock is received and adjusted by batch, never typed here.
                            <div className="vstock-batch" title="Tracked by batch: receive or adjust stock from Manage stock">
                              <span className="vcell-label">Stock</span>
                              <span className="tabular vstock-n">{r.loadedAvailable ?? 0}</span>
                              {r.id && r.loadedAvailable != null ? (
                                <Link to={`/inventory/${r.id}`}>Manage stock</Link>
                              ) : (
                                <span className="muted">Receive after saving</span>
                              )}
                            </div>
                          ) : (
                            <label className="vcell" data-error={cellErrors.available}>
                              <span className="vcell-label">Stock</span>
                              <input
                                className="input"
                                {...fieldAttrs.wholeNumber}
                                maxLength={9}
                                aria-label="Stock"
                                value={r.available}
                                onChange={(e) => {
                                  clearRowError(key, 'available');
                                  setRow(gi, ri, { available: e.target.value, stockEdited: true });
                                }}
                                placeholder="10"
                                {...invalid('available')}
                              />
                              {message('available')}
                            </label>
                          )}
                          <label className="vcheck">
                            <input
                              type="checkbox"
                              aria-label="Active"
                              checked={r.isActive}
                              onChange={(e) => setRow(gi, ri, { isActive: e.target.checked })}
                            />
                            <span className="vcell-label">Active</span>
                          </label>
                          <button
                            type="button"
                            className="icon-btn danger vrow-x"
                            onClick={() => dropSize(gi, r.size)}
                            aria-label={`Remove ${lc(A1)} ${r.size}`}
                            title={`Remove ${lc(A1)} ${r.size}`}
                          >
                            <X size={15} aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            ))}

            <p className="field-hint" style={{ margin: 'var(--s-3) 0 0' }}>
              Stock is the sellable count. Saving applies the change you typed (new figure minus the one
              shown), so units ordered while this page was open stay sold. Batch-tracked stock is changed
              from Manage stock.
            </p>
          </section>

          <section className="card card-body">
            <div className="card-head">
              <div>
                <h3>Shipping &amp; customs</h3>
                <p>
                  Declared to the courier on every shipment, for all variants. Couriers bill the greater of
                  actual and volumetric weight, so wrong numbers cost money on each parcel.
                </p>
              </div>
            </div>
            <div className="pf-grid-5">
              {/* Whole numbers as text (the shared wholeNumber rule), so the range is checked on save
                  and shown under the field rather than by a spinner that lets 0 or 9999 through. */}
              <div className="field">
                <label htmlFor="pf-weight">Weight per unit (g)</label>
                <input
                  id="pf-weight"
                  name="weightGrams"
                  className="input"
                  {...fieldAttrs.wholeNumber}
                  maxLength={5}
                  value={weightGrams}
                  onChange={(e) => {
                    unflag(e);
                    setWeightGrams(e.target.value);
                  }}
                  aria-describedby="pf-weight-hint"
                />
                <span id="pf-weight-hint" className="field-hint">1 to {WEIGHT_MAX_G.toLocaleString('en-IN')} g</span>
              </div>
              <div className="field">
                <label htmlFor="pf-length">Length (cm)</label>
                <input
                  id="pf-length"
                  name="lengthCm"
                  className="input"
                  {...fieldAttrs.wholeNumber}
                  maxLength={3}
                  value={lengthCm}
                  onChange={(e) => {
                    unflag(e);
                    setLengthCm(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="pf-breadth">Breadth (cm)</label>
                <input
                  id="pf-breadth"
                  name="breadthCm"
                  className="input"
                  {...fieldAttrs.wholeNumber}
                  maxLength={3}
                  value={breadthCm}
                  onChange={(e) => {
                    unflag(e);
                    setBreadthCm(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="pf-height">Height per unit (cm)</label>
                <input
                  id="pf-height"
                  name="heightCm"
                  className="input"
                  {...fieldAttrs.wholeNumber}
                  maxLength={3}
                  value={heightCm}
                  onChange={(e) => {
                    unflag(e);
                    setHeightCm(e.target.value);
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="pf-hsn">HSN code</label>
                <input
                  id="pf-hsn"
                  name="hsnCode"
                  className="input"
                  {...fieldAttrs.hsn}
                  value={hsnCode}
                  onChange={(e) => {
                    unflag(e);
                    setHsnCode(e.target.value);
                  }}
                  placeholder="6109"
                />
              </div>
            </div>
          </section>

          <section className="card card-body">
            <div className="card-head">
              <div>
                <h3>Category metafields</h3>
                <p>
                  Attributes used for filtering, search and shopping feeds.{' '}
                  {axes.map((a) => a.name).join(', ')} {axes.length > 1 ? 'are' : 'is'} taken from the variants.
                </p>
              </div>
              {(category || type) && <span className="mf-cat-tag">{category || type}</span>}
            </div>
            <div className="mf-grid">
              {A2 && (
                <MetafieldSelect
                  label={A2}
                  options={derivedColours}
                  value={derivedColours}
                  readOnly
                  swatch={!!axes[1]?.swatch}
                />
              )}
              <MetafieldSelect label={A1} options={derivedSizes} value={derivedSizes} readOnly />
              {A3 && (
                <MetafieldSelect label={A3} options={derivedFabrics} value={derivedFabrics} readOnly />
              )}
              {(opts?.metafields ?? []).map((def) => (
                <MetafieldSelect
                  key={def.key}
                  label={def.label}
                  options={def.options}
                  single={def.single}
                  value={metafields[def.key] ?? []}
                  onChange={(vals) => setMf(def.key, vals)}
                />
              ))}
            </div>
          </section>
        </div>

        <aside className="pf-side">
          <section className="card card-body">
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="pf-status" className="pf-side-title">
                Status
              </label>
              <select id="pf-status" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                <option value="draft">Draft</option>
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
              <span className="field-hint">{STATUS_HINT[status]}</span>
            </div>
          </section>

          <section className="card card-body">
            <h3 className="pf-side-title">Summary</h3>
            <dl className="pf-summary">
              <div>
                <dt>Variants</dt>
                <dd>
                  {allRows.length}
                  {activeCount !== allRows.length && <span className="muted"> · {activeCount} active</span>}
                </dd>
              </div>
              <div>
                <dt>Price</dt>
                <dd>{priceRange}</dd>
              </div>
              <div>
                <dt>Stock</dt>
                <dd className={stockTotal <= 0 ? 'stock-out' : undefined}>
                  {stockTotal <= 0 ? 'Out of stock' : `${stockTotal.toLocaleString('en-IN')} units`}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card card-body" style={{ overflow: 'visible' }}>
            <h3 className="pf-side-title">Organisation</h3>
            <div className="field">
              <label htmlFor="pf-type">Type</label>
              <input
                id="pf-type"
                className="input"
                list="dl-types"
                maxLength={120}
                value={type}
                onChange={(e) => setType(e.target.value)}
                placeholder="Select or type…"
              />
            </div>
            <div className="field">
              <label htmlFor="pf-vendor">Vendor</label>
              <input
                id="pf-vendor"
                className="input"
                list="dl-vendors"
                maxLength={120}
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="pf-category">Category</label>
              <input
                id="pf-category"
                className="input"
                list="dl-categories"
                maxLength={120}
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Select or type…"
              />
            </div>
            <div className="field">
              <label>Collections</label>
              <CollectionPicker
                value={collectionIds}
                collections={collections}
                onChange={setCollectionIds}
                onCreate={createCollectionInline}
              />
            </div>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Tags</label>
              <TagInput value={tags} suggestions={opts?.tags ?? []} onChange={setTags} />
            </div>
          </section>

          <section className="card card-body">
            <h3 className="pf-side-title">Tax &amp; stock control</h3>
            <div className="field">
              <label htmlFor="pf-gst">GST rate</label>
              <select
                id="pf-gst"
                value={effectiveTaxRate}
                onChange={(e) => setTaxRate(e.target.value)}
                disabled={!isOwner}
                aria-describedby={!isOwner ? 'pf-gst-owner' : undefined}
              >
                <option value="">
                  Store default{storeSettings ? ` (${storeSettings.tax.gstRate}%)` : ''}
                </option>
                {gstChoices.map((bps) => (
                  <option key={bps} value={String(bps)}>
                    {bps / 100}%
                  </option>
                ))}
              </select>
              {!isOwner && (
                <span id="pf-gst-owner" className="field-hint">
                  {taxNotCopied
                    ? 'Not copied: only the store owner can set a product’s own rate. This copy uses the store default until they do.'
                    : 'Only the store owner can change the GST rate.'}
                </span>
              )}
            </div>
            <div className="field">
              <label htmlFor="pf-low-stock">Low-stock alert at</label>
              <input
                id="pf-low-stock"
                name="lowStock"
                className="input"
                {...fieldAttrs.wholeNumber}
                maxLength={7}
                value={typeof lowStockShared === 'number' ? String(lowStockShared) : ''}
                onChange={(e) => {
                  unflag(e);
                  setLowStockAll(e.target.value);
                }}
                placeholder={lowStockShared === 'mixed' ? 'Varies by variant' : 'Store default'}
              />
              <span className="field-hint">
                Applies to every variant; leave blank for the store default.
              </span>
            </div>
            <p className="field-hint" style={{ margin: '0 0 var(--s-4)' }}>
              {storeSettings?.tax.inclusive === false
                ? 'GST is added to the price at checkout.'
                : 'Prices include GST; the rate decides how much of each sale is tax.'}{' '}
              Orders keep the rate they were sold at.
            </p>
            <label className={`check-row${rxLocked ? ' is-locked' : ''}`}>
              <input
                type="checkbox"
                checked={rxRequired}
                disabled={rxLocked}
                onChange={(e) => setRxRequired(e.target.checked)}
              />
              <span>
                <b>Prescription-only</b>
                <span className="field-hint">
                  {rxLocked ? 'Only the store owner can turn this off. ' : ''}
                  {rxSettings?.mode === 'upload'
                    ? 'Checkout asks the customer to upload a prescription, and the order ships after you approve it.'
                    : rxSettings?.mode === 'approved'
                      ? 'Checkout needs a prescription you have already approved.'
                      : 'Prescription checks are off for this store, so this has no effect until they are turned on (Prescriptions page).'}
                </span>
              </span>
            </label>
            <label className="check-row" style={{ marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={trackShared === true}
                ref={(el) => {
                  if (el) el.indeterminate = trackShared === 'mixed';
                }}
                onChange={(e) => setTrackAll(e.target.checked)}
              />
              <span>
                <b>Track batches and expiry dates</b>
                <span className="field-hint">
                  {trackShared === 'mixed'
                    ? 'Some variants are tracked by batch and some are not. Ticking this applies to all of them.'
                    : 'Stock is received with a batch number and expiry date and sold earliest expiry first. Variants that already hold stock are switched from Manage stock.'}
                </span>
              </span>
            </label>
          </section>
        </aside>
      </form>

      {/* Floating save bar: only while something differs from what was loaded. */}
      {dirty && (
        <div className="savebar" role="region" aria-label="Unsaved changes">
          <span className="savebar-msg">
            <span className="savebar-dot" aria-hidden="true" />
            Unsaved changes
          </span>
          <div className="savebar-actions">
            <button type="button" className="btn btn-ghost savebar-discard" onClick={seed} disabled={saving}>
              Discard
            </button>
            <button className="btn btn-primary" form="product-form" disabled={saving}>
              {saving && <span className="spin" aria-hidden="true" />}
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
