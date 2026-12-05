/**
 * Client-side CSV handling for the stock import: a small RFC 4180 parser and the pure mapping
 * from parsed cells to the import endpoint's rows. No DOM, no React — easy to unit test.
 */
import type { ImportRow } from '../../lib/inventory-api';
import { isIsoDate, rupeesToPaise } from './format';

/**
 * Parses CSV text into rows of cells. Handles quoted cells with commas, line breaks and doubled
 * quotes (""), CRLF/LF/CR line endings and a leading byte-order mark. Fully blank lines are
 * dropped. Each row carries the 1-based line it started on, so problems can point at it.
 */
export function parseCsv(text: string): { cells: string[]; line: number }[] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const out: { cells: string[]; line: number }[] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) out.push({ cells: row, line: rowLine });
    row = [];
    cell = '';
  };

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        if (ch === '\n' || (ch === '\r' && src[i + 1] !== '\n')) line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === '') {
      // An opening quote; whitespace before it is not part of the value.
      cell = '';
      quoted = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) endRow();
  return out;
}

/**
 * The export prefixes cells starting with = + - @ with a ' (CSV injection guard). Undo that so
 * an exported file imports back unchanged.
 */
export function unguard(cell: string): string {
  const t = cell.trim();
  return /^'[=+\-@]/.test(t) ? t.slice(1) : t;
}

/** Accepted header names for each import field (lower-cased, spaces/dashes as underscores). */
const HEADER_ALIASES: Record<keyof ImportRow | 'location' | 'unitCost', string[]> = {
  sku: ['sku'],
  quantity: ['quantity', 'qty', 'count', 'counted', 'on_hand'],
  batchNumber: ['batch', 'batch_number', 'batch_no', 'lot', 'lot_number', 'lot_no'],
  mfgDate: ['mfg_date', 'mfg', 'manufactured', 'manufacture_date', 'manufacturing_date'],
  expiryDate: ['expiry_date', 'expiry', 'exp_date', 'expires', 'best_before'],
  unitCost: ['unit_cost', 'cost', 'unit_cost_inr', 'unit_cost_rupees'],
  unitCostAmount: ['unit_cost_paise', 'unit_cost_amount'],
  location: ['location', 'location_name', 'location_code'],
};

function normaliseHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, '_')
    .replace(/[()₹]/g, '')
    .replace(/_+$/, '');
}

/**
 * Accepts YYYY-MM-DD, and DD/MM/YYYY or DD-MM-YYYY (how most spreadsheets in India write
 * dates). Returns YYYY-MM-DD, '' for blank, or null when unreadable.
 */
export function normaliseDate(raw: string): string | null {
  const t = raw.trim();
  if (!t) return '';
  if (isIsoDate(t)) return t;
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  return isIsoDate(iso) ? iso : null;
}

/** The API's ceiling for one row's quantity. */
const MAX_QUANTITY = 1_000_000;
/** The API's longest SKU and batch number; a longer one would fail the whole request. */
const MAX_SKU = 100;
const MAX_BATCH = 64;

export type ImportProblem = { line: number; sku: string; message: string };

export type MappedImport = {
  rows: ImportRow[];
  /** CSV line each row came from, parallel to `rows`. */
  lines: number[];
  problems: ImportProblem[];
  /**
   * Lines skipped without blocking the import, each with the reason: a row with no SKU (an
   * export lists variants that have none) cannot be matched to a variant, so it is left out.
   */
  skipped: ImportProblem[];
  /** Rows dropped because their location column names a different location. */
  skippedOtherLocation: number;
  /** Header fields that were recognised, for the preview. */
  columns: string[];
  headerError: string | null;
};

/**
 * Turns parsed CSV into import rows. The first row must be a header with at least `sku` and a
 * quantity column. When the file has a location column (an export does), rows naming another
 * location are skipped rather than applied to the chosen one. Rows with a blank SKU are skipped
 * too, each listed in `skipped` as a warning: they cannot be matched to a variant, and an export
 * includes variants that have no SKU.
 */
export function mapImportRows(
  parsed: { cells: string[]; line: number }[],
  opts: { mode: 'count' | 'receive'; locationNames: string[] },
): MappedImport {
  const empty: MappedImport = {
    rows: [],
    lines: [],
    problems: [],
    skipped: [],
    skippedOtherLocation: 0,
    columns: [],
    headerError: null,
  };
  const [header, ...body] = parsed;
  if (!header) return { ...empty, headerError: 'The file is empty.' };

  const names = header.cells.map(normaliseHeader);
  const col = (field: keyof typeof HEADER_ALIASES): number =>
    names.findIndex((n) => HEADER_ALIASES[field].includes(n));
  const idx = {
    sku: col('sku'),
    quantity: col('quantity'),
    batchNumber: col('batchNumber'),
    mfgDate: col('mfgDate'),
    expiryDate: col('expiryDate'),
    unitCost: col('unitCost'),
    unitCostAmount: col('unitCostAmount'),
    location: col('location'),
  };
  if (idx.sku < 0 || idx.quantity < 0) {
    return {
      ...empty,
      headerError:
        'The first row must be a header with a "sku" column and a "quantity" column (an exported file\'s "on_hand" column also works).',
    };
  }
  const columns = (Object.keys(idx) as (keyof typeof idx)[]).filter((k) => idx[k] >= 0);

  const wanted = new Set(opts.locationNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  const get = (cells: string[], i: number) => (i >= 0 ? unguard(cells[i] ?? '') : '');

  const out: MappedImport = { ...empty, columns };
  const seen = new Map<string, number>();
  for (const { cells, line } of body) {
    const sku = get(cells, idx.sku);
    const location = get(cells, idx.location);
    if (location && wanted.size > 0 && !wanted.has(location.toLowerCase())) {
      out.skippedOtherLocation++;
      continue;
    }
    const problem = (message: string) => out.problems.push({ line, sku, message });

    if (!sku) {
      out.skipped.push({ line, sku, message: 'No SKU, so it cannot be matched to a variant.' });
      continue;
    }
    if (sku.length > MAX_SKU) {
      problem(`SKU is longer than ${MAX_SKU} characters.`);
      continue;
    }
    const qtyText = get(cells, idx.quantity).replace(/,/g, '');
    const min = opts.mode === 'count' ? 0 : 1;
    if (!/^\d+$/.test(qtyText) || Number(qtyText) < min || Number(qtyText) > MAX_QUANTITY) {
      problem(
        opts.mode === 'count'
          ? `Quantity must be a whole number from 0 to ${MAX_QUANTITY.toLocaleString('en-IN')}.`
          : `Quantity must be a whole number from 1 to ${MAX_QUANTITY.toLocaleString('en-IN')}.`,
      );
      continue;
    }
    const row: ImportRow = { sku, quantity: Number(qtyText) };

    const batch = get(cells, idx.batchNumber);
    if (batch.length > MAX_BATCH) {
      problem(`Batch number is longer than ${MAX_BATCH} characters.`);
      continue;
    }
    if (batch) row.batchNumber = batch;

    const mfg = normaliseDate(get(cells, idx.mfgDate));
    const expiry = normaliseDate(get(cells, idx.expiryDate));
    if (mfg === null) {
      problem('Manufacture date is not a date (use YYYY-MM-DD or DD/MM/YYYY).');
      continue;
    }
    if (expiry === null) {
      problem('Expiry date is not a date (use YYYY-MM-DD or DD/MM/YYYY).');
      continue;
    }
    if (mfg && expiry && mfg > expiry) {
      problem('Manufacture date is after the expiry date.');
      continue;
    }
    if (mfg) row.mfgDate = mfg;
    if (expiry) row.expiryDate = expiry;

    const paiseText = get(cells, idx.unitCostAmount);
    const rupeeText = get(cells, idx.unitCost);
    if (paiseText) {
      if (!/^\d+$/.test(paiseText)) {
        problem('Unit cost in paise must be a whole number.');
        continue;
      }
      row.unitCostAmount = Number(paiseText);
    } else if (rupeeText) {
      const paise = rupeesToPaise(rupeeText);
      if (paise === null || Number.isNaN(paise)) {
        problem('Unit cost must be an amount in rupees, like 120 or 120.50.');
        continue;
      }
      row.unitCostAmount = paise;
    }

    // A count sets a figure, so the same SKU and lot twice would be ambiguous (the API refuses it).
    if (opts.mode === 'count') {
      const key = `${sku.toLowerCase()}\u0000${(row.batchNumber ?? '').toLowerCase()}`;
      const first = seen.get(key);
      if (first !== undefined) {
        problem(`Same SKU${row.batchNumber ? ' and batch' : ''} as line ${first}. A count can set only one figure for each.`);
        continue;
      }
      seen.set(key, line);
    }

    out.rows.push(row);
    out.lines.push(line);
  }
  return out;
}

/**
 * The CSV line an import error points at. The API's `row` is 1-based over the rows sent (the
 * header is never sent), so row n is `rows[n - 1]`, which came from `lines[n - 1]`.
 */
export function fileLineOf(mapped: Pick<MappedImport, 'lines'>, row: number): number | null {
  return Number.isInteger(row) && row >= 1 ? (mapped.lines[row - 1] ?? null) : null;
}
