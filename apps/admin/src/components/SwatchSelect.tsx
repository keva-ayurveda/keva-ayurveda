import { useEffect, useRef, useState } from 'react';

/** Known colour → swatch hex. Unknown names get a stable generated hue so they still show a chip. */
const SWATCH_HEX: Record<string, string> = {
  black: '#1C1917',
  white: '#FFFFFF',
  beige: '#E3D9BE',
  grey: '#8A8A8A',
  gray: '#8A8A8A',
  navy: '#1F2A44',
  olive: '#6B6B3A',
  maroon: '#6E1E2B',
  brown: '#7A4A2B',
  blue: '#2563EB',
  green: '#3F7D5A',
  red: '#DC2626',
  cream: '#F1ECE3',
  mustard: '#C99A2E',
  lavender: '#B9A6D6',
  pink: '#F4C2CD',
  purple: '#7C3AED',
  gold: '#C9A227',
};

function hashHue(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

export function swatchHex(name: string): string {
  if (!name) return 'transparent';
  const key = name.trim().toLowerCase();
  return SWATCH_HEX[key] ?? `hsl(${hashHue(key)} 45% 55%)`;
}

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

export default function SwatchSelect({
  value,
  options,
  onChange,
  onAddOption,
  placeholder = 'Colour',
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  onAddOption?: (v: string) => void;
  placeholder?: string;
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
        {value ? (
          <>
            <span className="sw" style={{ background: swatchHex(value) }} />
            <span className="sw-name">{value}</span>
          </>
        ) : (
          <span className="sw-ph">{placeholder}</span>
        )}
        <span className="sw-caret">{Chevron}</span>
      </button>

      {open && (
        <div className={`swatch-menu ${dropUp ? 'up' : ''}`}>
          <div className="swatch-list">
            {options.length === 0 && <div className="sw-empty">No options yet</div>}
            {options.map((c) => (
              <button
                type="button"
                key={c}
                className={`swatch-opt ${c === value ? 'on' : ''}`}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
              >
                <span className="sw" style={{ background: swatchHex(c) }} />
                <span className="sw-name">{c}</span>
                {c === value && <span className="sw-check">{Check}</span>}
              </button>
            ))}
          </div>

          {adding ? (
            <div className="swatch-add">
              <input
                autoFocus
                className="input"
                value={draft}
                placeholder="New colour name"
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
              {Plus} Add new colour
            </button>
          )}
        </div>
      )}
    </div>
  );
}
