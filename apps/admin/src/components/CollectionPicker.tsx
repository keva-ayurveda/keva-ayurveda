import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { AdminCollection } from '../lib/api';

/** Multi-select collection pills — pick from existing collections or create a new one inline. */
export default function CollectionPicker({
  value,
  collections,
  onChange,
  onCreate,
}: {
  value: string[];
  collections: AdminCollection[];
  onChange: (ids: string[]) => void;
  onCreate: (title: string) => Promise<AdminCollection>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  // Why the last inline create failed, shown under the picker until the next keystroke.
  const [createErr, setCreateErr] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const byId = new Map(collections.map((c) => [c.id, c]));
  const selected = value.map((id) => byId.get(id)).filter(Boolean) as AdminCollection[];
  const query = q.trim().toLowerCase();
  const available = collections.filter(
    (c) => !value.includes(c.id) && c.title.toLowerCase().includes(query),
  );
  const exact = collections.some((c) => c.title.toLowerCase() === query);

  const add = (id: string) => {
    if (!value.includes(id)) onChange([...value, id]);
    setQ('');
  };
  const remove = (id: string) => onChange(value.filter((v) => v !== id));

  const create = async () => {
    const title = q.trim();
    if (!title) return;
    setCreating(true);
    setCreateErr('');
    try {
      const c = await onCreate(title);
      add(c.id);
    } catch (e) {
      setCreateErr(`Could not create “${title}”. ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <div className="pill-field coll-field" ref={ref}>
        {selected.map((c) => (
          <span className="pill" key={c.id}>
            {c.title}
            <button type="button" className="pill-x" onClick={() => remove(c.id)} aria-label={`Remove ${c.title}`}>
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          className="pill-input"
          value={q}
          maxLength={200}
          autoComplete="off"
          placeholder={selected.length ? 'Add another' : 'Search or create a collection'}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQ(e.target.value);
            setCreateErr('');
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (available.length && (query === available[0]!.title.toLowerCase() || !exact)) {
                if (exact) {
                  const m = available.find((c) => c.title.toLowerCase() === query);
                  if (m) return add(m.id);
                }
                // no exact existing → create
              }
              if (query && !exact) void create();
              else if (available[0]) add(available[0].id);
            }
          }}
        />
        {open && (
          <div className="pill-menu">
            {available.map((c) => (
              <button type="button" key={c.id} className="pill-opt" onClick={() => add(c.id)}>
                {c.title}
              </button>
            ))}
            {available.length === 0 && !q && <div className="sw-empty">All collections added</div>}
            {query && !exact && (
              <button type="button" className="pill-opt create" onClick={() => void create()} disabled={creating}>
                {creating ? 'Creating…' : `+ Create “${q.trim()}”`}
              </button>
            )}
          </div>
        )}
      </div>
      {/* The parent `.field` lays this out under the picker, like a field message. */}
      {createErr && (
        <span className="err-inline" role="alert">
          {createErr}
        </span>
      )}
    </>
  );
}
