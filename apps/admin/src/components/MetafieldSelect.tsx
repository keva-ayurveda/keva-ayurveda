import { swatchHex } from './SwatchSelect';
import { X } from 'lucide-react';

/**
 * Chip-style picker for a category metafield. Renders selected values as removable chips inside a
 * bordered box plus a native dropdown to add more (Shopify "category metafields" look).
 *
 * - `single`   → selecting replaces the value; otherwise values append.
 * - `readOnly` → chips only, no add/remove (used for variant-derived Colour / Size / Fabric).
 * - `swatch`   → prefix each chip with its colour swatch dot.
 */
export default function MetafieldSelect({
  label,
  options,
  value,
  onChange,
  single = false,
  readOnly = false,
  swatch = false,
}: {
  label: string;
  options: string[];
  value: string[];
  onChange?: (next: string[]) => void;
  single?: boolean;
  readOnly?: boolean;
  swatch?: boolean;
}) {
  const remaining = options.filter((o) => !value.includes(o));
  const canAdd = single ? options.length > 0 : remaining.length > 0;

  const add = (v: string) => {
    if (!v || !onChange) return;
    onChange(single ? [v] : [...value, v]);
  };
  const remove = (v: string) => onChange?.(value.filter((x) => x !== v));

  return (
    <div className="mf-row">
      <label className="mf-label">{label}</label>
      <div className={`mf-box ${readOnly ? 'ro' : ''}`}>
        {value.length === 0 && readOnly && <span className="mf-empty">—</span>}
        {value.map((v) => (
          <span className="mf-chip" key={v}>
            {swatch && <span className="mf-sw" style={{ background: swatchHex(v) }} />}
            {v}
            {!readOnly && (
              <button type="button" className="mf-x" onClick={() => remove(v)} aria-label={`Remove ${v}`}>
                <X size={13} aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {!readOnly && canAdd && (
          <select
            className="mf-add"
            value=""
            onChange={(e) => {
              add(e.target.value);
              e.currentTarget.selectedIndex = 0;
            }}
          >
            <option value="">{value.length ? '+ Add' : 'Select…'}</option>
            {(single ? options : remaining).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
