import { useEffect, useId, useRef, useState } from 'react';
import { inventoryErrorMessage, SEARCH_MAX, useVariantSearch, type InventoryRow } from '../../lib/inventory-api';
import { qty, variantName } from './format';

/**
 * Search box that finds variants through the stock list endpoint (`?q=`) and hands the picked
 * row back. Combobox pattern: ↑/↓ move, Enter picks, Esc closes.
 */
export default function VariantPicker({
  onPick,
  label = 'Add a product',
}: {
  onPick: (row: InventoryRow) => void;
  label?: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 200);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const search = useVariantSearch(q);
  const results = search.data?.items ?? [];
  useEffect(() => setActive(0), [q]);

  function pick(row: InventoryRow) {
    onPick(row);
    setText('');
    setQ('');
    setOpen(false);
    inputRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      // Never submit the surrounding form from the search box.
      e.preventDefault();
      const row = results[active];
      if (open && row) pick(row);
    } else if (e.key === 'Escape' && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  const showList = open && q.length > 0;
  const listId = `${id}-list`;

  return (
    <div className="inv-picker" ref={wrapRef}>
      <label htmlFor={`${id}-in`} className="sr-only">
        {label}
      </label>
      <input
        ref={inputRef}
        id={`${id}-in`}
        className="input"
        type="search"
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${id}-opt-${active}` : undefined}
        placeholder="Search a product, variant or SKU to add a line"
        maxLength={SEARCH_MAX}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
      />
      {showList && (
        <div className="inv-picker-menu" id={listId} role="listbox" aria-label="Matching variants">
          {search.isLoading || q !== text.trim() ? (
            <div className="inv-picker-note">Searching…</div>
          ) : search.error ? (
            <div className="inv-picker-note err">{inventoryErrorMessage(search.error)}</div>
          ) : results.length === 0 ? (
            <div className="inv-picker-note">No variant matches “{q}”.</div>
          ) : (
            results.map((r, i) => (
              <div
                key={r.variantId}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                className={`inv-picker-opt${i === active ? ' on' : ''}`}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(r);
                }}
              >
                <span className="inv-picker-name">{variantName(r.productTitle, r.variantTitle)}</span>
                <span className="inv-picker-meta">
                  {r.sku ? `SKU ${r.sku}` : 'No SKU'} · {qty(r.onHand)} on hand
                  {r.trackBatches ? ' · batches' : ''}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
