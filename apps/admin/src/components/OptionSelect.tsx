import { useEffect, useRef, useState } from 'react';

/**
 * Generic click-to-open dropdown for a single text value with optional free entry — the plain
 * sibling of SwatchSelect. Reuses the shared `.swatch-*` dropdown styles for a consistent look.
 */

const Chevron = (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Check = (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 13 4 4L19 7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Plus = (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export default function OptionSelect({
  value,
  options,
  onChange,
  onAddOption,
  placeholder = 'Select…',
  addLabel = 'Add new',
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  onAddOption?: (v: string) => void;
  placeholder?: string;
  addLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [draft, setDraft] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  // Open downward normally, but flip up when the trigger is near the bottom of the viewport.
  function toggle() {
    setOpen((o) => {
      const next = !o;
      if (next && ref.current) {
        const r = ref.current.getBoundingClientRect();
        setDropUp(window.innerHeight - r.bottom < 320);
      }
      return next;
    });
  }

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
        setAdding(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setAdding(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function commitNew() {
    const v = draft.trim();
    if (!v) return;
    onAddOption?.(v);
    onChange(v);
    setDraft('');
    setAdding(false);
    setOpen(false);
  }

  return (
    <div className="swatch-select" ref={ref}>
      <button type="button" className="input swatch-trigger" onClick={toggle}>
        {value ? <span className="sw-name">{value}</span> : <span className="sw-ph">{placeholder}</span>}
        <span className="sw-caret">{Chevron}</span>
      </button>

      {open && (
        <div className={`swatch-menu ${dropUp ? 'up' : ''}`}>
          <div className="swatch-list">
            {options.length === 0 && <div className="sw-empty">No options yet</div>}
            {options.map((o) => (
              <button
                type="button"
                key={o}
                className={`swatch-opt ${o === value ? 'on' : ''}`}
                onClick={() => {
                  onChange(o);
                  setOpen(false);
                }}
              >
                <span className="sw-name">{o}</span>
                {o === value && <span className="sw-check">{Check}</span>}
              </button>
            ))}
          </div>

          {onAddOption &&
            (adding ? (
              <div className="swatch-add">
                <input
                  autoFocus
                  className="input"
                  value={draft}
                  placeholder="New value"
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitNew();
                    }
                  }}
                />
                <button type="button" className="btn btn-primary btn-sm" onClick={commitNew}>
                  Add
                </button>
              </div>
            ) : (
              <button type="button" className="swatch-addbtn" onClick={() => setAdding(true)}>
                {Plus} {addLabel}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
