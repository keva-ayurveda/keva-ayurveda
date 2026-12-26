import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';

const Chevron = (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A tag is a short label; a product carries a handful of them, not a paragraph. */
const MAX_TAG_LENGTH = 40;
const MAX_TAGS = 30;

/**
 * Tag pills. Pick a suggestion from the dropdown → it becomes a pill instantly. Or type a new
 * tag and press Enter/comma to create it. × or Backspace (on empty input) removes. Up to 30 tags
 * of 40 characters each; past that, nothing more is added.
 */
export default function TagInput({
  value,
  suggestions = [],
  onChange,
  placeholder = 'Add a tag',
}: {
  value: string[];
  suggestions?: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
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

  const has = (t: string) => value.some((v) => v.toLowerCase() === t.toLowerCase());

  const full = value.length >= MAX_TAGS;

  const add = (raw: string) => {
    const t = raw.replace(/,$/, '').trim();
    if (!t || t.length > MAX_TAG_LENGTH || full) return;
    if (!has(t)) onChange([...value, t]);
    setDraft('');
    inputRef.current?.focus();
  };
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));

  const query = draft.trim().toLowerCase();
  const available = full ? [] : suggestions.filter((s) => !has(s) && s.toLowerCase().includes(query));
  const exact = has(draft.trim()) || suggestions.some((s) => s.toLowerCase() === query);
  const canCreate = !!query && !exact && !full;

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(draft);
    } else if (e.key === 'Backspace' && !draft && value.length) {
      remove(value.length - 1);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="pill-field" ref={ref}>
      {value.map((t, i) => (
        <span className="pill" key={`${t}-${i}`}>
          {t}
          <button type="button" className="pill-x" onClick={() => remove(i)} aria-label={`Remove ${t}`}>
            <X size={13} aria-hidden="true" />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        className="pill-input"
        value={draft}
        maxLength={MAX_TAG_LENGTH}
        autoComplete="off"
        placeholder={full ? `Up to ${MAX_TAGS} tags` : value.length ? '' : placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setDraft(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKey}
      />
      <button
        type="button"
        className="pill-caret"
        onClick={() => {
          setOpen((o) => !o);
          inputRef.current?.focus();
        }}
        aria-label="Toggle suggestions"
      >
        {Chevron}
      </button>
      {open && (available.length > 0 || canCreate) && (
        <div className="pill-menu">
          {available.map((s) => (
            // onMouseDown-preventDefault keeps input focus so the click registers before blur.
            <button
              type="button"
              key={s}
              className="pill-opt"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(s)}
            >
              {s}
            </button>
          ))}
          {canCreate && (
            <button
              type="button"
              className="pill-opt create"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(draft)}
            >
              + Create “{draft.trim()}”
            </button>
          )}
        </div>
      )}
    </div>
  );
}
