import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { slugify } from '@store/core';
import type { AdminCollection, AdminProduct } from '../lib/api';
import { requiredText } from '../lib/field-attrs';
import {
  useCollection,
  useCollections,
  useDeleteCollection,
  useProducts,
  useSaveCollection,
} from '../lib/queries';
import { BlockSkeleton } from '../components/Skeleton';
import ImageField from '../components/ImageField';
import { SITE_HOST } from '../lib/brand';

interface CollectionDetail {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  isFeatured: boolean;
  publishedAt: string | null;
  imagePath: string | null;
  products: { id: string; title: string; handle: string; status: string }[];
}

/** Past these the SERP truncates, so the counter turns amber as a nudge, not a block. */
const SEO_TITLE_MAX = 60;
const SEO_DESC_MAX = 160;

/**
 * Live character count for the two search fields. The server caps at a slightly higher
 * hard limit (70 / 200) — this is the point Google starts cutting, which is the number
 * whoever is writing the copy actually needs to see.
 */
function CharCount({ value, max }: { value: string; max: number }) {
  if (!value) return null;
  const over = value.length > max;
  return (
    <span
      style={{
        fontSize: 11.5,
        fontWeight: 600,
        color: over ? 'var(--accent)' : 'var(--muted)',
      }}
    >
      {value.length}/{max}
      {over ? ' — will be truncated in search results' : ''}
    </span>
  );
}

export default function CollectionForm() {
  const { id } = useParams();
  const [params] = useSearchParams();
  // `?from=<id>` prefills a brand-new collection from an existing one — same products, same
  // settings, new name.
  const copyFrom = params.get('from');
  const editing = !!id;
  const duplicating = !editing && !!copyFrom;
  const mode = editing ? 'edit' : duplicating ? 'duplicate' : 'new';
  const nav = useNavigate();

  const { data: allProducts = [] } = useProducts();
  const { data: allCollections = [], isSuccess: collectionsLoaded } =
    useCollections<AdminCollection[]>();
  const {
    data: collection,
    isLoading: loading,
    error: loadError,
  } = useCollection<CollectionDetail>(id ?? copyFrom ?? undefined);
  const saveCollection = useSaveCollection(id);
  const deleteCollection = useDeleteCollection();

  const [title, setTitle] = useState('');
  const [handle, setHandle] = useState('');
  const [description, setDescription] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [isFeatured, setIsFeatured] = useState(false);
  // New collections go live unless switched off; existing ones load their current state.
  const [published, setPublished] = useState(true);
  const [imagePath, setImagePath] = useState('');
  const [productIds, setProductIds] = useState<string[]>([]);
  const [err, setErr] = useState('');

  // add-product search
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  // Handles are unique and derived from the title, so a copy's name is suffixed until its handle
  // is free. Without this the create POST would quietly return the colliding collection instead.
  const takenHandles = useMemo(
    () => new Set(allCollections.filter((c) => c.id !== id).map((c) => c.handle)),
    [allCollections, id],
  );
  const copyTitle = (base: string) => {
    let next = `${base} (Copy)`;
    for (let n = 2; takenHandles.has(slugify(next)); n++) next = `${base} (Copy ${n})`;
    return next;
  };

  // Seed once per (mode, source collection) — not on every background refetch, or in-progress
  // edits (e.g. after the window regains focus) would get silently overwritten mid-editing.
  // Mode is part of the key because /collections/:id and /collections/new render the same element,
  // so React keeps this instance mounted across that navigation. A duplicate additionally waits
  // for the collection list, which it needs to pick a free handle.
  const seedKey =
    mode === 'new'
      ? 'new'
      : collection && (mode === 'edit' || collectionsLoaded)
        ? `${mode}:${collection.id}`
        : '';
  useEffect(() => {
    if (!seedKey) return;
    if (mode === 'new') {
      setTitle('');
      setHandle('');
      setDescription('');
      setSeoTitle('');
      setSeoDescription('');
      setIsFeatured(false);
      setPublished(true);
      setImagePath('');
      setProductIds([]);
      setErr('');
      return;
    }
    if (!collection) return;
    const copy = mode === 'duplicate';
    setTitle(copy ? copyTitle(collection.title) : collection.title);
    setHandle(copy ? '' : collection.handle);
    setDescription(collection.description || '');
    setSeoTitle(collection.seoTitle || '');
    setSeoDescription(collection.seoDescription || '');
    setIsFeatured(collection.isFeatured);
    setPublished(collection.publishedAt != null);
    setImagePath(collection.imagePath || '');
    setProductIds(collection.products.map((p) => p.id));
    setErr('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const byId = useMemo(() => new Map(allProducts.map((p) => [p.id, p])), [allProducts]);
  const selected = productIds.map((pid) => byId.get(pid)).filter((p): p is AdminProduct => !!p);
  const query = q.trim().toLowerCase();
  const matches = allProducts
    .filter((p) => !productIds.includes(p.id) && p.title.toLowerCase().includes(query))
    .slice(0, 25);

  const add = (pid: string) => {
    if (!productIds.includes(pid)) setProductIds((xs) => [...xs, pid]);
    setQ('');
  };
  const remove = (pid: string) => setProductIds((xs) => xs.filter((x) => x !== pid));

  // The shared slugify (@store/core), which the server also derives the handle with on create.
  const newHandle = slugify(title);
  // Members that will actually show: the store lists active products only.
  const activeCount = selected.filter((p) => p.status === 'active').length;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    // On create the server treats a taken handle as "you meant the existing one" and returns it
    // untouched — which would silently discard everything typed here. Catch it before sending.
    if (!editing && takenHandles.has(newHandle)) {
      setErr(`“${newHandle}” is already taken by another collection. Pick a different name.`);
      return;
    }
    try {
      await saveCollection.mutateAsync({
        title: title.trim(),
        description,
        seoTitle,
        seoDescription,
        isFeatured,
        published,
        imagePath: imagePath || null,
        productIds,
      });
      nav('/collections');
    } catch (e2) {
      setErr(String(e2));
    }
  }

  async function del() {
    if (!confirm(`Delete the “${title}” collection? Products are kept.`)) return;
    try {
      await deleteCollection.mutateAsync(id!);
      nav('/collections');
    } catch (e) {
      setErr(String(e));
    }
  }

  const saving = saveCollection.isPending || deleteCollection.isPending;

  const heading = editing
    ? 'Edit collection'
    : duplicating
      ? 'Duplicate collection'
      : 'New collection';

  if (loading) {
    return (
      <>
        <div className="topbar">
          <h1>{heading}</h1>
        </div>
        <BlockSkeleton lines={5} />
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
            <>
              <Link className="btn btn-ghost" to={`/collections/new?from=${id}`}>
                Duplicate
              </Link>
              <button type="button" className="btn btn-danger" onClick={del} disabled={saving}>
                Delete
              </button>
            </>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => nav('/collections')}>
            Cancel
          </button>
          <button className="btn btn-primary" form="collection-form" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create collection'}
          </button>
        </div>
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}
      {duplicating && collection && (
        <p className="dup-note">
          Copied from <strong>{collection.title}</strong>. Renamed so its URL stays unique —
          everything else, including all {collection.products.length} product
          {collection.products.length === 1 ? '' : 's'}, carried over. Nothing is saved until you
          create it.
        </p>
      )}

      <form id="collection-form" onSubmit={save}>
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
            <div>
              <h3 id="collection-published-label" style={{ margin: 0 }}>
                Show in store
              </h3>
              <p id="collection-published-help" className="muted" style={{ margin: '4px 0 0', fontSize: 13 }}>
                {!published
                  ? 'Hidden. Shoppers can’t see this collection or open its page.'
                  : productIds.length > 0 && activeCount === 0
                    ? 'On, but none of its products are active yet, so shoppers won’t see it until one is.'
                    : 'Shoppers can see this collection and its page. Only active products are listed.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={published}
              aria-labelledby="collection-published-label"
              aria-describedby="collection-published-help"
              onClick={() => setPublished((v) => !v)}
            >
              <span className="switch-thumb" />
            </button>
          </div>
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div className="field">
            <label>Title</label>
            <input
              className="input"
              {...requiredText}
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          {/* Always derived from the title on the server, so it's shown read-only either way. */}
          <div className="field">
            <label>Handle (URL)</label>
            <input className="input" value={editing ? handle : newHandle} disabled />
          </div>
          <div className="field">
            <label>Description</label>
            <textarea
              rows={3}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <ImageField
            label="Image"
            hint="Shown on this collection's card in the store. Landscape photos (about 4:3) suit it best; without one the card shows an icon."
            url={imagePath}
            onChange={setImagePath}
            folder="collections"
          />
          <label
            style={{
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: 'var(--accent)' }}
            />
            Feature on the storefront home
          </label>
        </div>

        {/* Both fields are overrides. Left blank, the storefront falls back to the
            editorial copy in apps/storefront/lib/collection-seo.ts for the core fits,
            and to the title/description above for everything else — so an empty form
            is a valid, sensible state rather than a missing listing. */}
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Search listing</h3>
          <p className="muted" style={{ marginTop: -6, marginBottom: 18, fontSize: 13 }}>
            How this collection appears on Google. Leave blank to use the defaults.
          </p>
          <div className="field">
            <label>Page title</label>
            <input
              className="input"
              value={seoTitle}
              maxLength={70}
              placeholder="Oversized T-Shirts for Men — 240 GSM Cotton"
              onChange={(e) => setSeoTitle(e.target.value)}
            />
            <CharCount value={seoTitle} max={SEO_TITLE_MAX} />
          </div>
          <div className="field">
            <label>Meta description</label>
            <textarea
              rows={3}
              value={seoDescription}
              maxLength={200}
              placeholder="Shop premium oversized t-shirts for men in 240 GSM French terry cotton…"
              onChange={(e) => setSeoDescription(e.target.value)}
            />
            <CharCount value={seoDescription} max={SEO_DESC_MAX} />
          </div>
          {(seoTitle || seoDescription) && (
            <div
              style={{
                marginTop: 4,
                padding: 14,
                borderRadius: 'var(--r-md)',
                background: 'var(--sand)',
              }}
            >
              <div style={{ fontSize: 10.5, letterSpacing: '.12em', textTransform: 'uppercase', fontWeight: 600, color: 'var(--muted)', marginBottom: 8 }}>
                Preview
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {SITE_HOST} › collections › {editing ? handle : newHandle}
              </div>
              {/* Google's result-title blue, not a theme colour: this block imitates a search result. */}
              <div style={{ fontSize: 16, color: '#1a0dab', margin: '2px 0 3px' }}>
                {seoTitle || title}
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-soft)', lineHeight: 1.5 }}>
                {seoDescription || '—'}
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16, overflow: 'visible' }}>
          <h3 style={{ marginTop: 0 }}>Products ({productIds.length})</h3>

          <div className="pill-field coll-field" ref={searchRef} style={{ marginBottom: 14 }}>
            <input
              className="pill-input"
              value={q}
              maxLength={100}
              placeholder="Search products to add…"
              onFocus={() => setOpen(true)}
              onChange={(e) => {
                setQ(e.target.value);
                setOpen(true);
              }}
            />
            {open && matches.length > 0 && (
              <div className="pill-menu">
                {matches.map((p) => (
                  <button
                    type="button"
                    key={p.id}
                    className="pill-opt"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => add(p.id)}
                  >
                    {p.title}
                    <span className="muted"> · {p.handle}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {selected.length === 0 ? (
            <p className="muted">No products yet. Search above to add some.</p>
          ) : (
            <div className="member-list">
              {selected.map((p) => (
                <div className="member" key={p.id}>
                  <div>
                    {p.title}
                    <span className={`badge ${p.status}`} style={{ marginLeft: 8 }}>
                      {p.status}
                    </span>
                    <div className="muted">{p.handle}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => remove(p.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

      </form>
    </>
  );
}
