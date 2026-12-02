import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { AdminCollection, AdminVariant, MediaItem, ProductOptions } from '../lib/api';
import {
  useCollections,
  useCreateCollection,
  useProduct,
  useProductOptions,
  useProducts,
  useSaveProduct,
} from '../lib/queries';
import SwatchSelect from '../components/SwatchSelect';
import MultiOptionSelect from '../components/MultiOptionSelect';
import MetafieldSelect from '../components/MetafieldSelect';
import MediaManager from '../components/MediaManager';
import RichTextEditor from '../components/RichTextEditor';
import TagInput from '../components/TagInput';
import CollectionPicker from '../components/CollectionPicker';
import { CATEGORY_METAFIELDS } from '../lib/metafields';
import { BlockSkeleton } from '../components/Skeleton';
import { BRAND_NAME } from '../lib/brand';

/** Distinct, non-empty variant option values in first-seen order (for derived Colour/Size/Fabric). */
const distinct = (xs: string[]) => Array.from(new Set(xs.map((x) => x.trim()).filter(Boolean)));

/**
 * One variant, minus the colour/fabric it shares with its group. A product's variants are the
 * cross-product of colourway × size, so the editor groups them by colour + fabric and lets each
 * group pick a whole size run at once instead of repeating the colourway on every row.
 */
interface VRow {
  id?: string;
  size: string; // option1
  price: string; // rupees
  compareAt: string; // MRP rupees ('' = none)
  sku: string;
  available: string; // stock
  isActive: boolean;
}

/** A colourway: one colour + fabric pairing, and its per-size variants. */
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

const DEFAULT_PRICE = '949';
const DEFAULT_STOCK = '10';

/** A newly ticked size. Price/MRP carry over from a sibling; stock and SKU never do. */
const emptyRow = (size: string, proto?: VRow): VRow => ({
  size,
  price: proto?.price ?? DEFAULT_PRICE,
  compareAt: proto?.compareAt ?? '',
  // A SKU identifies exactly one variant, so a new size always starts without one.
  sku: '',
  available: DEFAULT_STOCK,
  isActive: true,
});

/** The single Black / Cotton / M colourway a brand-new product starts from. */
const firstGroup = (): VGroup => ({
  key: newKey(),
  colour: 'Black',
  fabric: 'Cotton',
  rows: [emptyRow('M')],
});

/**
 * The next colourway. It inherits the previous group's size run, fabric and price — the usual case
 * is "same shirt, new colour" — but its colour is left blank so it can't silently collide.
 */
const nextGroup = (proto?: VGroup): VGroup => ({
  key: newKey(),
  colour: '',
  fabric: proto?.fabric ?? 'Cotton',
  rows: (proto?.rows.length ? proto.rows.map((r) => r.size) : ['M']).map((s) =>
    emptyRow(s, proto?.rows[0]),
  ),
});

/**
 * Case-insensitive lookup key for a combination of option values. Joined on NUL rather than a
 * space so that "Off White" + "" can't collide with "Off" + "White".
 */
const optionKey = (...parts: string[]) => parts.map((s) => s.trim().toLowerCase()).join('\0');

/** Group loaded variants by colour + fabric, preserving the order each pairing first appears in. */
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
      price: String(Math.round(v.priceAmount / 100)),
      compareAt: v.compareAtAmount ? String(Math.round(v.compareAtAmount / 100)) : '',
      sku: v.sku || '',
      available: String(v.available ?? 0),
      isActive: v.isActive,
    });
  }
  return out.length ? out : [firstGroup()];
}

/**
 * Nothing stops two groups from naming the same colour + fabric, which would submit colliding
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

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

/** Defaults for a blank product — shared by the initial state and the reset back to /products/new. */
const BLANK = {
  type: 'T-Shirt',
  vendor: BRAND_NAME,
  weightGrams: '250',
  lengthCm: '30',
  breadthCm: '24',
  heightCm: '3',
};

export default function ProductForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  // `?from=<id>` prefills a brand-new product from an existing one, so a near-identical listing
  // (next colourway, next fabric) is a few edits rather than a whole form.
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
  const saveProduct = useSaveProduct(id);
  const createCollection = useCreateCollection();

  const [title, setTitle] = useState('');
  const [handle, setHandle] = useState('');
  const [handleTouched, setHandleTouched] = useState(false);
  const [type, setType] = useState(BLANK.type);
  const [vendor, setVendor] = useState(BLANK.vendor);
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<Status>('draft');
  const [customPrintEligible, setCustomPrintEligible] = useState(false);
  const [groups, setGroups] = useState<VGroup[]>([firstGroup()]);
  const [metafields, setMetafields] = useState<Record<string, string[]>>({});
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [opts, setOpts] = useState<ProductOptions | null>(null);
  const [err, setErr] = useState('');
  // Shipping/customs — one set per product, applied to all of its variants.
  const [weightGrams, setWeightGrams] = useState(BLANK.weightGrams);
  const [lengthCm, setLengthCm] = useState(BLANK.lengthCm);
  const [breadthCm, setBreadthCm] = useState(BLANK.breadthCm);
  const [heightCm, setHeightCm] = useState(BLANK.heightCm);
  const [hsnCode, setHsnCode] = useState('');

  // Suggestion lists are locally augmented as you type a new colour/size, so seed once and let
  // local edits take over from there — re-seeding on a background refetch would drop them.
  useEffect(() => {
    if (fetchedOpts && !opts) setOpts(fetchedOpts);
  }, [fetchedOpts, opts]);

  function resetBlank() {
    setTitle('');
    setHandle('');
    setHandleTouched(false);
    setType(BLANK.type);
    setVendor(BLANK.vendor);
    setCategory('');
    setDescription('');
    setStatus('draft');
    setCustomPrintEligible(false);
    setGroups([firstGroup()]);
    setMetafields({});
    setMedia([]);
    setTags([]);
    setCollectionIds([]);
    setWeightGrams(BLANK.weightGrams);
    setLengthCm(BLANK.lengthCm);
    setBreadthCm(BLANK.breadthCm);
    setHeightCm(BLANK.heightCm);
    setHsnCode('');
    setErr('');
  }

  // Seed the form once per (mode, source product) — NOT on every background refetch, or an
  // in-progress edit (e.g. after the window regains focus) would get silently overwritten
  // mid-typing. Mode is part of the key because /products/:id and /products/new render the same
  // element, so React keeps this instance mounted across that navigation — the previous screen's
  // state has to be cleared here rather than by a remount.
  const seedKey = `${mode}:${product?.id ?? ''}`;
  useEffect(() => {
    if (mode === 'new') {
      resetBlank();
      return;
    }
    if (!product) return;
    const copy = mode === 'duplicate';
    setTitle(copy ? `${product.title} (Copy)` : product.title);
    setHandle(copy ? '' : product.handle);
    // A copy's handle stays untouched so it keeps tracking the title as you rename it.
    setHandleTouched(!copy);
    setType(product.productType || '');
    setVendor(product.vendor || BLANK.vendor);
    setCategory(product.category || '');
    setDescription(product.description || '');
    // A copy is never ready to go live as-is, so it always starts as a draft.
    setStatus(copy ? 'draft' : product.status);
    setCustomPrintEligible(product.customPrintEligible);
    setGroups(toGroups(product.variants, copy));
    const first = product.variants[0];
    if (first) {
      setWeightGrams(String(first.weightGrams ?? 250));
      setLengthCm(String(first.lengthCm ?? 30));
      setBreadthCm(String(first.breadthCm ?? 24));
      setHeightCm(String(first.heightCm ?? 3));
      setHsnCode(first.hsnCode ?? '');
    }
    setMetafields(product.metafields ?? {});
    // Media rows hold absolute URLs, so a copy points at the same uploaded files — no re-upload.
    setMedia(product.media ?? []);
    setTags(product.tags ?? []);
    setCollectionIds(product.collectionIds ?? []);
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey]);

  // Handles are globally unique, so an auto-derived one is suffixed until it's free — otherwise
  // duplicating the same product twice would only fail at save time with a 409.
  const takenHandles = useMemo(
    () => new Set(allProducts.filter((p) => p.id !== id).map((p) => p.handle)),
    [allProducts, id],
  );
  const derivedHandle = useMemo(() => {
    const base = slug(title);
    if (!base || !takenHandles.has(base)) return base;
    let n = 2;
    while (takenHandles.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }, [title, takenHandles]);

  const effectiveHandle = handleTouched ? handle : derivedHandle;

  const setGroupField = (gi: number, patch: Partial<Omit<VGroup, 'rows' | 'key'>>) =>
    setGroups((gs) => gs.map((g, j) => (j === gi ? { ...g, ...patch } : g)));

  const setRow = (gi: number, ri: number, patch: Partial<VRow>) =>
    setGroups((gs) =>
      gs.map((g, j) =>
        j === gi ? { ...g, rows: g.rows.map((r, k) => (k === ri ? { ...r, ...patch } : r)) } : g,
      ),
    );

  // Reconcile a group's rows to the ticked size set: kept sizes hold on to their stock, SKU and id,
  // newly ticked ones are seeded from a sibling, and unticked ones fall away.
  const setSizes = (gi: number, sizes: string[]) =>
    setGroups((gs) =>
      gs.map((g, j) => {
        if (j !== gi) return g;
        const kept = new Map(g.rows.map((r) => [r.size, r]));
        return { ...g, rows: sizes.map((s) => kept.get(s) ?? emptyRow(s, g.rows[0])) };
      }),
    );

  // Persist a newly-typed colour into the shared list so it appears on every row immediately.
  const addColour = (c: string) =>
    setOpts((o) =>
      o
        ? {
            ...o,
            colours: Array.from(new Set([...o.colours, c])).sort((a, b) => a.localeCompare(b)),
          }
        : o,
    );
  // Sizes keep their curated order (S, M, L…), so a new custom size is appended rather than sorted.
  const addSize = (s: string) =>
    setOpts((o) => (o ? { ...o, sizes: Array.from(new Set([...o.sizes, s])) } : o));
  const addGroup = () => setGroups((gs) => [...gs, nextGroup(gs[gs.length - 1])]);

  // Dropping a saved variant isn't cosmetic — the save deletes it, releases its stock and unlinks
  // it from past orders — so anything already persisted asks first. Unsaved rows go quietly.
  const confirmDropSize = (gi: number, size: string) => {
    const g = groups[gi];
    if (!g?.rows.find((r) => r.size === size)?.id) return true;
    return confirm(
      `Remove ${[g.colour, size].filter(Boolean).join(' / ')}? Saving will delete this variant ` +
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
        `Remove ${g.colour || 'this colour'}? Saving will delete ${saved} variant${saved > 1 ? 's' : ''} ` +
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

  // Colour / Size / Fabric aren't entered twice — they're derived read-only from the variants.
  const derivedSizes = useMemo(
    () => distinct(groups.flatMap((g) => g.rows.map((r) => r.size))),
    [groups],
  );
  const derivedColours = useMemo(() => distinct(groups.map((g) => g.colour)), [groups]);
  const derivedFabrics = useMemo(() => distinct(groups.map((g) => g.fabric)), [groups]);

  // A group offers the shared size list plus any size already on its rows, so a size retired from
  // the catalogue still shows as ticked on the products that carry it.
  const sizeOptions = (g: VGroup) => distinct([...(opts?.sizes ?? []), ...g.rows.map((r) => r.size)]);

  // Image groups: every current variant colour, plus any colour that still has images attached.
  const mediaColours = useMemo(
    () => distinct([...derivedColours, ...media.map((m) => m.color ?? '')]),
    [derivedColours, media],
  );

  function toPayloadVariants() {
    const num = (s: string) => (s.trim() ? Number(s) : null);
    // Groups are an editing convenience only — the wire format stays one flat variant per size.
    return groups.flatMap((g) =>
      g.rows.map((r) => ({
        id: r.id,
        option1: r.size || null,
        option2: g.colour || null,
        option3: g.fabric || null,
        priceAmount: Math.round(Number(r.price) * 100),
        compareAtAmount: r.compareAt ? Math.round(Number(r.compareAt) * 100) : null,
        sku: r.sku || null,
        available: Number(r.available) || 0,
        isActive: r.isActive,
        // Apparel in one product barely varies in packed size, so these are set per product and
        // written to every variant — enough for the carrier to bill volumetric weight correctly.
        weightGrams: num(weightGrams),
        lengthCm: num(lengthCm),
        breadthCm: num(breadthCm),
        heightCm: num(heightCm),
        hsnCode: hsnCode.trim() || null,
      })),
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (groups.every((g) => g.rows.length === 0)) {
      setErr('Pick at least one size.');
      return;
    }
    const dup = findDuplicate(groups);
    if (dup) {
      setErr(`${dup} is listed twice. Each colour + fabric + size can only exist once.`);
      return;
    }
    try {
      await saveProduct.mutateAsync({
        title,
        handle: effectiveHandle,
        description,
        productType: type,
        vendor,
        category,
        status,
        metafields,
        media,
        tags,
        collectionIds,
        customPrintEligible,
        variants: toPayloadVariants(),
      });
      nav('/');
    } catch (e2) {
      setErr(String(e2));
    }
  }

  const saving = saveProduct.isPending;
  const heading = editing ? 'Edit product' : duplicating ? 'Duplicate product' : 'New product';

  if (loading) {
    return (
      <>
        <div className="topbar">
          <h1>{heading}</h1>
        </div>
        <BlockSkeleton lines={7} />
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>{heading}</h1>
        {/* `form` ties these to the <form> below, so the actions can sit up here in the sticky
            header while the submit button still submits it. */}
        <div className="topbar-actions">
          {editing && (
            <Link className="btn btn-ghost" to={`/products/new?from=${id}`}>
              Duplicate
            </Link>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => nav('/')}>
            Cancel
          </button>
          <button className="btn btn-primary" form="product-form" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create product'}
          </button>
        </div>
      </div>
      {(err || loadError) && <div className="err">{err || String(loadError)}</div>}
      {duplicating && product && (
        <p className="dup-note">
          Copied from <strong>{product.title}</strong>. Title, handle and status were reset —
          everything else, including prices, stock and SKUs, carried over. Nothing is saved until you
          create it.
        </p>
      )}

      {/* Shared option suggestions — render as native comboboxes (dropdown + free entry). */}
      <datalist id="dl-fabrics">
        {(opts?.fabrics ?? []).map((o) => (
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

      <form id="product-form" onSubmit={submit}>
        <div className="pf-top">
          <div className="card" style={{ padding: 24 }}>
            <div className="field">
              <label>Title</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="row">
              <div className="field">
                <label>Handle (URL)</label>
                <input
                  className="input"
                  value={effectiveHandle}
                  onChange={(e) => {
                    setHandleTouched(true);
                    setHandle(e.target.value);
                  }}
                  disabled={editing}
                />
              </div>
              <div className="field">
                <label>Type</label>
                <input
                  className="input"
                  list="dl-types"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  placeholder="Select or type…"
                />
              </div>
              <div className="field">
                <label>Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value as Status)}>
                  <option value="draft">Draft</option>
                  <option value="active">Active</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
              <div className="field">
                <label>Custom printing</label>
                <label className="vcheck">
                  <input
                    type="checkbox"
                    checked={customPrintEligible}
                    onChange={(e) => setCustomPrintEligible(e.target.checked)}
                  />
                  Available in the "Design Your Own" sticker picker
                </label>
              </div>
            </div>
            <div className="row">
              <div className="field">
                <label>Vendor</label>
                <input
                  className="input"
                  list="dl-vendors"
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Category</label>
                <input
                  className="input"
                  list="dl-categories"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="Select or type…"
                />
              </div>
            </div>
            <div className="field">
              <label>Description</label>
              <RichTextEditor value={description} onChange={setDescription} />
            </div>
          </div>

          <div className="card" style={{ padding: 24, overflow: 'visible' }}>
            <h3 style={{ marginTop: 0, marginBottom: 16 }}>Product organization</h3>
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
          </div>
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16, overflow: 'visible' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <h3 style={{ margin: 0 }}>Variants &amp; stock</h3>
            <button type="button" className="btn btn-ghost" onClick={addGroup}>
              + Add colour
            </button>
          </div>

          {groups.map((g, gi) => (
            <div className="vgroup" key={g.key}>
              <div className="vgroup-head">
                <div className="vfield">
                  <span className="vfield-label">Colour</span>
                  <SwatchSelect
                    value={g.colour}
                    options={opts?.colours ?? []}
                    onChange={(c) => setGroupField(gi, { colour: c })}
                    onAddOption={addColour}
                  />
                </div>
                <div className="vfield">
                  <span className="vfield-label">Fabric</span>
                  <input
                    className="input"
                    list="dl-fabrics"
                    aria-label="Fabric"
                    value={g.fabric}
                    onChange={(e) => setGroupField(gi, { fabric: e.target.value })}
                    placeholder="Fabric"
                  />
                </div>
                <div className="vfield vfield-sizes">
                  <span className="vfield-label">Sizes</span>
                  <MultiOptionSelect
                    value={g.rows.map((r) => r.size)}
                    options={sizeOptions(g)}
                    onChange={(sizes) => setSizes(gi, sizes)}
                    onAddOption={addSize}
                    onBeforeRemove={(s) => confirmDropSize(gi, s)}
                    placeholder="Pick sizes"
                    addLabel="Add size"
                  />
                </div>
                <button
                  type="button"
                  className="x vgroup-x"
                  onClick={() => rmGroup(gi)}
                  disabled={groups.length === 1}
                  aria-label="Remove colour"
                >
                  ×
                </button>
              </div>

              {g.rows.length === 0 ? (
                <p className="muted vgroup-empty">Pick at least one size for this colour.</p>
              ) : (
                <>
                  <div className="vtable-head">
                    <div>Size</div>
                    <div>Price ₹</div>
                    <div>MRP ₹</div>
                    <div>SKU</div>
                    <div>Stock</div>
                    <div>Active</div>
                    <div />
                  </div>
                  {g.rows.map((r, ri) => (
                    <div className="vtable-row" key={r.id ?? `${g.key}-${r.size}`}>
                      <div className="vsize">{r.size || '—'}</div>
                      <input
                        className="input"
                        type="number"
                        min="0"
                        aria-label="Price"
                        value={r.price}
                        onChange={(e) => setRow(gi, ri, { price: e.target.value })}
                        placeholder="949"
                      />
                      <input
                        className="input"
                        type="number"
                        min="0"
                        aria-label="MRP"
                        value={r.compareAt}
                        onChange={(e) => setRow(gi, ri, { compareAt: e.target.value })}
                        placeholder="—"
                      />
                      <input
                        className="input"
                        aria-label="SKU"
                        value={r.sku}
                        onChange={(e) => setRow(gi, ri, { sku: e.target.value })}
                        placeholder="SKU"
                      />
                      <input
                        className="input"
                        type="number"
                        min="0"
                        aria-label="Stock"
                        value={r.available}
                        onChange={(e) => setRow(gi, ri, { available: e.target.value })}
                        placeholder="10"
                      />
                      <label className="vcheck">
                        <input
                          type="checkbox"
                          aria-label="Active"
                          checked={r.isActive}
                          onChange={(e) => setRow(gi, ri, { isActive: e.target.checked })}
                        />
                      </label>
                      <button
                        type="button"
                        className="x"
                        onClick={() => dropSize(gi, r.size)}
                        aria-label={`Remove size ${r.size}`}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          ))}

          <p className="muted" style={{ fontSize: 12, marginTop: 10, marginBottom: 0 }}>
            Each colour carries its own size run — tick sizes to add them, untick to remove. Stock is
            the sellable count; editing it adjusts on-hand while preserving units already reserved by
            open orders.
          </p>
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Shipping &amp; customs</h3>
          <p className="muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 16 }}>
            Declared to Delhivery on every shipment. Couriers bill the greater of actual and
            volumetric weight, so wrong numbers here cost real money on each parcel. Applies to all
            variants of this product.
          </p>
          <div className="row">
            <div className="field">
              <label>Weight per unit (g)</label>
              <input
                className="input"
                type="number"
                min="1"
                value={weightGrams}
                onChange={(e) => setWeightGrams(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Length (cm)</label>
              <input
                className="input"
                type="number"
                min="1"
                value={lengthCm}
                onChange={(e) => setLengthCm(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Breadth (cm)</label>
              <input
                className="input"
                type="number"
                min="1"
                value={breadthCm}
                onChange={(e) => setBreadthCm(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Height per unit (cm)</label>
              <input
                className="input"
                type="number"
                min="1"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
              />
            </div>
            <div className="field">
              <label>HSN code</label>
              <input
                className="input"
                value={hsnCode}
                onChange={(e) => setHsnCode(e.target.value)}
                placeholder="6109"
                maxLength={12}
              />
            </div>
          </div>
        </div>

        <div className="pf-cols">
          <div className="card" style={{ padding: 24 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 4,
              }}
            >
              <h3 style={{ margin: 0 }}>Category metafields</h3>
              {(category || type) && <span className="mf-cat-tag">{category || type}</span>}
            </div>
            <p className="muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 16 }}>
              Taxonomy attributes used for filtering, search and shopping feeds. Colour, Size and
              Fabric are taken from the variants above.
            </p>
            <div className="mf-grid">
              <MetafieldSelect
                label="Colour"
                options={derivedColours}
                value={derivedColours}
                readOnly
                swatch
              />
              <MetafieldSelect label="Size" options={derivedSizes} value={derivedSizes} readOnly />
              <MetafieldSelect
                label="Fabric"
                options={derivedFabrics}
                value={derivedFabrics}
                readOnly
              />
              {CATEGORY_METAFIELDS.map((def) => (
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
          </div>

          <div className="card" style={{ padding: 24 }}>
            <h3 style={{ marginTop: 0, marginBottom: 4 }}>Media</h3>
            <p className="muted" style={{ fontSize: 12, marginTop: 0, marginBottom: 16 }}>
              Upload images or paste a URL for each colour. Drag thumbnails to reorder — the first
              is the main image.
            </p>
            <MediaManager colours={mediaColours} media={media} onChange={setMedia} />
          </div>
        </div>

      </form>
    </>
  );
}
