import { useId, useRef, useState } from 'react';
import { errorText, type BlogCategory } from '../../lib/blog-api';
import './blog.css';

/**
 * A post's categories: tick any number, and mark one of the ticked ones as primary. "+ New
 * category" creates one through the API and ticks it, without leaving the editor.
 */
export default function CategoryPicker({
  categories,
  loading,
  value,
  primaryId,
  onChange,
  onCreate,
}: {
  categories: BlogCategory[];
  loading: boolean;
  /** Selected category ids, in the order they were ticked. */
  value: string[];
  primaryId: string | null;
  onChange: (ids: string[], primaryId: string | null) => void;
  onCreate: (name: string) => Promise<BlogCategory>;
}) {
  const id = useId();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const openRef = useRef<HTMLButtonElement>(null);

  // The primary is always one of the selected categories; the first one when none was chosen.
  const primary = primaryId && value.includes(primaryId) ? primaryId : (value[0] ?? null);

  function toggle(catId: string, on: boolean) {
    const next = on ? [...value, catId] : value.filter((v) => v !== catId);
    onChange(next, primary && next.includes(primary) ? primary : (next[0] ?? null));
  }

  async function create() {
    const n = name.trim();
    if (!n || busy) return;
    const existing = categories.find((c) => c.name.toLowerCase() === n.toLowerCase());
    setErr('');
    setBusy(true);
    try {
      const cat = existing ?? (await onCreate(n));
      if (!value.includes(cat.id)) onChange([...value, cat.id], primary ?? cat.id);
      setName('');
      setAdding(false);
      requestAnimationFrame(() => openRef.current?.focus());
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <fieldset className="blog-cats" aria-labelledby={`${id}-legend`}>
        <legend className="sr-only" id={`${id}-legend`}>
          Categories
        </legend>
        {categories.length === 0 && (
          <div className="blog-cats-empty">{loading ? 'Loading categories…' : 'No categories yet. Add the first one below.'}</div>
        )}
        {categories.map((c) => {
          const on = value.includes(c.id);
          return (
            <div className="blog-cat" key={c.id}>
              <label>
                <input type="checkbox" checked={on} onChange={(e) => toggle(c.id, e.target.checked)} />
                <span>{c.name}</span>
              </label>
              {on && (
                <label className={`blog-primary${primary === c.id ? ' on' : ''}`}>
                  <input
                    type="radio"
                    name={`${id}-primary`}
                    checked={primary === c.id}
                    onChange={() => onChange(value, c.id)}
                    aria-label={`Make ${c.name} the primary category`}
                  />
                  Primary
                </label>
              )}
            </div>
          );
        })}
      </fieldset>

      {adding ? (
        <div className="blog-newcat">
          <label className="sr-only" htmlFor={`${id}-new`}>
            New category name
          </label>
          <input
            id={`${id}-new`}
            className="input"
            autoFocus
            value={name}
            maxLength={120}
            placeholder="New category name"
            aria-invalid={err ? true : undefined}
            aria-describedby={err ? `${id}-err` : undefined}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              // Enter must add the category, not submit the post form this sits in.
              if (e.key === 'Enter') {
                e.preventDefault();
                void create();
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                setAdding(false);
                setErr('');
                requestAnimationFrame(() => openRef.current?.focus());
              }
            }}
          />
          <button type="button" className="btn btn-primary" disabled={busy || !name.trim()} onClick={() => void create()}>
            {busy ? 'Adding…' : 'Add'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              setAdding(false);
              setErr('');
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <button ref={openRef} type="button" className="blog-linkbtn" onClick={() => setAdding(true)}>
          + New category
        </button>
      )}
      {err && (
        <span className="err-inline" id={`${id}-err`} role="alert">
          {err}
        </span>
      )}
    </div>
  );
}
