import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { errorText, type BlogTag } from '../../lib/blog-api';
import './blog.css';

const MAX_OPTIONS = 30;
/** The longest tag name the API takes. */
const TAG_NAME_MAX = 120;

/**
 * A post's tags as removable chips. Type to search the existing tags; arrow keys move through
 * the matches and Enter picks the highlighted one. With nothing highlighted, Enter adds the typed
 * name: the existing tag of that name, or a new one created through the API. Backspace on an
 * empty box removes the last chip.
 */
export default function TagPicker({
  inputId,
  tags,
  value,
  onChange,
  onCreate,
}: {
  inputId: string;
  /** Every existing tag. */
  tags: BlogTag[];
  /** Selected tag ids, in order. */
  value: string[];
  onChange: (ids: string[]) => void;
  onCreate: (name: string) => Promise<BlogTag>;
}) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  // -1: nothing highlighted, Enter acts on the typed name.
  const [active, setActive] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  const byId = new Map(tags.map((t) => [t.id, t]));
  const name = draft.trim();
  const q = name.toLowerCase();
  const matches = tags
    .filter((t) => !value.includes(t.id) && (!q || t.name.toLowerCase().includes(q)))
    .slice(0, MAX_OPTIONS);
  const exact = q ? tags.find((t) => t.name.toLowerCase() === q) : undefined;
  const canCreate = !!q && !exact;
  // Options, in menu order: the matches, then "create" when the name is new.
  const count = matches.length + (canCreate ? 1 : 0);
  const current = Math.min(active, count - 1);
  const optionId = (i: number) => `${id}-opt-${i}`;

  function add(tagId: string) {
    if (!value.includes(tagId)) onChange([...value, tagId]);
    setDraft('');
    setActive(-1);
    setErr('');
    inputRef.current?.focus();
  }

  async function create() {
    if (!name || busy) return;
    setErr('');
    setBusy(true);
    try {
      // The API answers with the existing tag when the slug is already taken.
      add((await onCreate(name)).id);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function choose(i: number) {
    const m = matches[i];
    if (m) add(m.id);
    else if (canCreate) void create();
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      // Never submit the post form from here.
      e.preventDefault();
      if (!name) return;
      if (open && current >= 0) choose(current);
      else if (exact) add(exact.id);
      else void create();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else if (count) setActive(current + 1 >= count ? 0 : current + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (count) setActive(current <= 0 ? count - 1 : current - 1);
    } else if (e.key === 'Backspace' && !draft && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  const showMenu = open && count > 0;

  return (
    <>
      <div className="pill-field blog-tags" ref={ref}>
        {value.map((tagId) => {
          const label = byId.get(tagId)?.name ?? '…';
          return (
            <span className="pill" key={tagId}>
              {label}
              <button
                type="button"
                className="pill-x"
                onClick={() => onChange(value.filter((v) => v !== tagId))}
                aria-label={`Remove tag ${label}`}
              >
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          id={inputId}
          className="pill-input"
          role="combobox"
          aria-expanded={showMenu}
          aria-controls={`${id}-menu`}
          aria-autocomplete="list"
          aria-activedescendant={showMenu && current >= 0 ? optionId(current) : undefined}
          aria-describedby={`${id}-hint`}
          autoComplete="off"
          maxLength={TAG_NAME_MAX}
          value={draft}
          aria-busy={busy}
          placeholder={value.length ? 'Add another' : 'Search or create a tag'}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setDraft(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={onKey}
        />
        {showMenu && (
          <div className="pill-menu" id={`${id}-menu`} role="listbox" aria-label="Tags">
            {matches.map((t, i) => (
              // onMouseDown-preventDefault keeps input focus so the click registers before blur.
              <button
                type="button"
                key={t.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === current}
                tabIndex={-1}
                className="pill-opt"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => add(t.id)}
              >
                {t.name}
              </button>
            ))}
            {canCreate && (
              <button
                type="button"
                id={optionId(matches.length)}
                role="option"
                aria-selected={current === matches.length}
                tabIndex={-1}
                className="pill-opt create"
                disabled={busy}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(matches.length)}
                onClick={() => void create()}
              >
                {busy ? 'Creating…' : `+ Create “${name}”`}
              </button>
            )}
          </div>
        )}
      </div>
      <span className="field-hint" id={`${id}-hint`}>
        Type to search and use the arrow keys to pick a match. Enter adds the typed name, creating the tag if it is new.
      </span>
      {err && (
        <span className="err-inline" role="alert">
          {err}
        </span>
      )}
    </>
  );
}
