import { useEffect, useRef, useState } from 'react';

/**
 * Multi-value sibling of OptionSelect: a click-to-open checklist with optional free entry.
 * Reuses the shared `.swatch-*` dropdown styles so it sits alongside SwatchSelect/OptionSelect.
 *
 * Selections are emitted in `options` order rather than tick order, so a size run always reads
 * S → M → L → XL no matter which box the user ticked first.
 */

const Chevron = (
  <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Check = (
  <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
    <path d="m5 13 4 4L19 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
const Plus = (
  <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export default function MultiOptionSelect({
  value,
  options,
  onChange,
  onAddOption,
  onBeforeRemove,
  placeholder = 'Select…',
  addLabel = 'Add new',
}: {
  value: string[];
  options: string[];
  onChange: (v: string[]) => void;
  onAddOption?: (v: string) => void;
  /** Veto hook for unticking — return false to keep the value selected (e.g. a destructive drop). */
  onBeforeRemove?: (v: string) => boolean;
  placeholder?: string;
  addLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const [draft, setDraft] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const selected = new Set(value);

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

  // Values not present in `options` (a legacy size, say) are kept on the end rather than dropped.
  function emit(next: Set<string>) {
    const known = new Set(options);
    onChange([...options.filter((o) => next.has(o)), ...[...next].filter((v) => !known.has(v))]);
  }

  function toggleOpt(o: string) {
    const next = new Set(selected);
    if (next.has(o)) {
      if (onBeforeRemove && !onBeforeRemove(o)) return;
      next.delete(o);
    } else {
      next.add(o);
    }
    emit(next);
  }

  function commitNew() {
    const v = draft.trim();
    if (!v) return;
    onAddOption?.(v);
    // The new value hasn't reached `options` yet this render, so append it directly.
    if (!selected.has(v)) onChange([...value, v]);
    setDraft('');
    setAdding(false);
  }

  return (
    <div className="swatch-select" ref={ref}>
      <button type="button" className="input swatch-trigger ms-trigger" onClick={toggle}>
        {value.length ? (
          <span className="ms-chips">
            {value.map((v) => (
              <span className="ms-chip" key={v}>
                {v}
              </span>
            ))}
          </span>
        ) : (
          <span className="sw-ph">{placeholder}</span>
        )}
        <span className="sw-caret">{Chevron}</span>
      </button>

      {open && (
        <div className={`swatch-menu ${dropUp ? 'up' : ''}`}>
          <div className="swatch-list">
            {options.length === 0 && <div className="sw-empty">No options yet</div>}
            {options.map((o) => {
              const on = selected.has(o);
              return (
                <button
                  type="button"
                  key={o}
                  className={`swatch-opt ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => toggleOpt(o)}
                >
                  <span className={`ms-box ${on ? 'on' : ''}`}>{on && Check}</span>
                  <span className="sw-name">{o}</span>
                </button>
              );
            })}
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
