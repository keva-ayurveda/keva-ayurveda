import { useEffect, useId, useMemo, useState } from 'react';
import {
  describeCode,
  IMPORT_MAX_ROWS,
  inventoryErrorMessage,
  useImportInventory,
  type ImportResult,
  type Location,
} from '../../lib/inventory-api';
import Dialog from './Dialog';
import { fileLineOf, mapImportRows, parseCsv, type MappedImport } from './csv';
import { fmtDate, inr, qty } from './format';

type Mode = 'count' | 'receive';

const PREVIEW_ROWS = 8;
const SHOWN_PROBLEMS = 50;

/**
 * Bulk count or receive from a CSV (POST /v1/admin/inventory/import). The file is parsed here,
 * checked with a dry run, and only then applied. The endpoint is all-or-nothing, so Apply is
 * offered only after a dry run of exactly these rows came back clean. Owner and manager only.
 */
export default function ImportDialog({
  locations,
  onClose,
  onDone,
}: {
  locations: Location[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const importer = useImportInventory();
  const active = useMemo(() => locations.filter((l) => l.isActive), [locations]);
  const [locationId, setLocationId] = useState(active.find((l) => l.isDefault)?.id ?? active[0]?.id ?? '');
  // Locations may still be loading when the dialog opens: pick the default once they arrive.
  useEffect(() => {
    if (!locationId && active.length) setLocationId(active.find((l) => l.isDefault)?.id ?? active[0]!.id);
  }, [active, locationId]);
  const [mode, setMode] = useState<Mode>('count');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState<{ cells: string[]; line: number }[] | null>(null);
  const [readErr, setReadErr] = useState('');
  const [err, setErr] = useState('');
  const [check, setCheck] = useState<ImportResult | null>(null);

  const location = active.find((l) => l.id === locationId) ?? null;

  const mapped: MappedImport | null = useMemo(() => {
    if (!parsed) return null;
    const names = location ? [location.name, location.code ?? ''] : [];
    return mapImportRows(parsed, { mode, locationNames: names });
  }, [parsed, mode, location]);

  const resetCheck = () => {
    setCheck(null);
    setErr('');
  };

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    resetCheck();
    setReadErr('');
    setParsed(null);
    const file = e.target.files?.[0];
    setFileName(file?.name ?? '');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setReadErr('The file is larger than 5 MB. Split it into smaller files.');
    try {
      setParsed(parseCsv(await file.text()));
    } catch {
      setReadErr('The file could not be read. Save it as CSV (comma separated) and try again.');
    }
  }

  const blocked =
    !mapped ||
    !!mapped.headerError ||
    mapped.problems.length > 0 ||
    mapped.rows.length === 0 ||
    mapped.rows.length > IMPORT_MAX_ROWS ||
    !locationId;

  function run(dryRun: boolean) {
    if (!mapped || blocked) return;
    setErr('');
    if (
      !dryRun &&
      mode === 'count' &&
      !confirm(
        `Replace the on-hand figure for ${qty(mapped.rows.length)} row${mapped.rows.length === 1 ? '' : 's'} at ${location?.name ?? 'this location'} with the counted figures?`,
      )
    ) {
      return;
    }
    importer.mutate(
      { locationId, mode, dryRun, rows: mapped.rows },
      {
        onSuccess: (res) => {
          if (dryRun || res.errors.length > 0) {
            setCheck(res);
            return;
          }
          onDone(
            mode === 'count'
              ? `Counts applied to ${qty(res.applied)} row${res.applied === 1 ? '' : 's'} at ${location?.name ?? 'the location'}.`
              : `Received ${qty(res.applied)} row${res.applied === 1 ? '' : 's'} at ${location?.name ?? 'the location'}.`,
          );
        },
        onError: (e2) => setErr(inventoryErrorMessage(e2)),
      },
    );
  }

  /** The CSV line an error's `row` (1-based over the rows sent) came from. */
  function csvLine(row: number): string {
    const line = mapped ? fileLineOf(mapped, row) : null;
    return line === null ? `row ${row}` : String(line);
  }

  const busy = importer.isPending;
  const clean = check !== null && check.errors.length === 0;
  const hasBatchCols = mapped?.columns.some((c) => c === 'batchNumber' || c === 'expiryDate') ?? false;
  const hasCost = mapped?.columns.some((c) => c === 'unitCost' || c === 'unitCostAmount') ?? false;

  return (
    <Dialog title="Import stock from CSV" onClose={onClose} busy={busy} wide>
      <p className="muted inv-dialog-help">
        Needs a header row with <code>sku</code> and <code>quantity</code>. Optional: <code>batch</code>,{' '}
        <code>mfg_date</code>, <code>expiry_date</code>, <code>unit_cost</code> (rupees). An exported file can be
        imported back: its <code>on_hand</code> column is read as the quantity, and rows for other locations or with no
        SKU are skipped and listed. A row for a batch-tracked variant needs a batch number, so fill in or delete exported
        rows whose batch is empty for such variants.
      </p>
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}

      <div className="row">
        <div className="field">
          <label htmlFor={`${id}-loc`}>Location</label>
          <select
            id={`${id}-loc`}
            value={locationId}
            onChange={(e) => {
              setLocationId(e.target.value);
              resetCheck();
            }}
          >
            {active.length === 0 && <option value="">No active location</option>}
            {active.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.isDefault ? ' (default)' : ''}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${id}-mode`}>What the file holds</label>
          <select
            id={`${id}-mode`}
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as Mode);
              resetCheck();
            }}
          >
            <option value="count">Stock count: set on hand to these figures</option>
            <option value="receive">Goods in: add these units</option>
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor={`${id}-file`}>CSV file</label>
        <input
          id={`${id}-file`}
          className="input"
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void onFile(e)}
          disabled={busy}
        />
      </div>

      {readErr && (
        <div className="err" role="alert">
          {readErr}
        </div>
      )}

      {mapped && (
        <div className="inv-import" aria-live="polite">
          {mapped.headerError ? (
            <div className="err" role="alert">
              {mapped.headerError}
            </div>
          ) : (
            <>
              <p className="inv-import-summary">
                <b>{fileName}</b>: {qty(mapped.rows.length)} row{mapped.rows.length === 1 ? '' : 's'} ready
                {mapped.problems.length > 0 && (
                  <>
                    , <span className="stock-out">{qty(mapped.problems.length)} with problems</span>
                  </>
                )}
                {mapped.skippedOtherLocation > 0 && (
                  <>
                    , {qty(mapped.skippedOtherLocation)} for other locations skipped
                  </>
                )}
                {mapped.skipped.length > 0 && (
                  <>
                    , {qty(mapped.skipped.length)} without a SKU skipped
                  </>
                )}
                .
              </p>
              {mapped.rows.length > IMPORT_MAX_ROWS && (
                <div className="err" role="alert">
                  A file can hold at most {qty(IMPORT_MAX_ROWS)} rows. Split it into smaller files.
                </div>
              )}

              {mapped.problems.length > 0 && (
                <>
                  <p className="err">Fix these lines in the file, then choose it again.</p>
                  <ProblemTable
                    rows={mapped.problems.slice(0, SHOWN_PROBLEMS).map((p) => ({
                      line: String(p.line),
                      sku: p.sku,
                      message: p.message,
                    }))}
                    more={mapped.problems.length - SHOWN_PROBLEMS}
                  />
                </>
              )}

              {mapped.skipped.length > 0 && (
                <>
                  <p className="muted">These lines are skipped and the rest can still be imported.</p>
                  <ProblemTable
                    rows={mapped.skipped.slice(0, SHOWN_PROBLEMS).map((p) => ({
                      line: String(p.line),
                      sku: p.sku,
                      message: p.message,
                    }))}
                    more={mapped.skipped.length - SHOWN_PROBLEMS}
                    heading="Note"
                  />
                </>
              )}

              {mapped.problems.length === 0 && mapped.rows.length > 0 && (
                <div className="inv-scroll">
                  <table>
                    <caption className="sr-only">First rows of the file</caption>
                    <thead>
                      <tr>
                        <th>SKU</th>
                        <th>{mode === 'count' ? 'Counted' : 'Units'}</th>
                        {hasBatchCols && <th>Batch</th>}
                        {hasBatchCols && <th>Expiry</th>}
                        {hasCost && <th>Unit cost</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {mapped.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                        <tr key={i}>
                          <td>{r.sku}</td>
                          <td className="tabular">{qty(r.quantity)}</td>
                          {hasBatchCols && <td>{r.batchNumber ?? '—'}</td>}
                          {hasBatchCols && <td>{fmtDate(r.expiryDate)}</td>}
                          {hasCost && <td className="tabular">{inr(r.unitCostAmount)}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {mapped.rows.length > PREVIEW_ROWS && (
                    <p className="muted inv-hint" style={{ padding: '8px 18px' }}>
                      and {qty(mapped.rows.length - PREVIEW_ROWS)} more
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {check && check.errors.length > 0 && (
        <div aria-live="polite">
          <p className="err" role="alert">
            The check found {qty(check.errors.length)} problem{check.errors.length === 1 ? '' : 's'}. Nothing was changed.
            Fix the file and choose it again.
          </p>
          <ProblemTable
            rows={check.errors.slice(0, SHOWN_PROBLEMS).map((e) => ({
              line: csvLine(e.row),
              sku: e.sku,
              message: describeCode(e.error),
            }))}
            more={check.errors.length - SHOWN_PROBLEMS}
          />
        </div>
      )}
      {clean && (
        <p className="ok" role="status">
          Check passed: all {qty(mapped?.rows.length ?? 0)} rows can be applied. Nothing has changed yet.
        </p>
      )}

      <div className="inv-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        {clean ? (
          <button type="button" className="btn btn-primary" disabled={busy || blocked} onClick={() => run(false)}>
            {busy ? 'Applying…' : mode === 'count' ? 'Apply counts' : 'Receive stock'}
          </button>
        ) : (
          <button type="button" className="btn btn-primary" disabled={busy || blocked} onClick={() => run(true)}>
            {busy ? 'Checking…' : 'Check file'}
          </button>
        )}
      </div>
    </Dialog>
  );
}

function ProblemTable({
  rows,
  more,
  heading = 'Problem',
}: {
  rows: { line: string; sku: string; message: string }[];
  more: number;
  heading?: string;
}) {
  return (
    <div className="inv-scroll">
      <table>
        <thead>
          <tr>
            <th>Line</th>
            <th>SKU</th>
            <th>{heading}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="tabular">{r.line}</td>
              <td>{r.sku || '—'}</td>
              <td className="inv-wrap">{r.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {more > 0 && (
        <p className="muted inv-hint" style={{ padding: '8px 18px' }}>
          and {qty(more)} more
        </p>
      )}
    </div>
  );
}
