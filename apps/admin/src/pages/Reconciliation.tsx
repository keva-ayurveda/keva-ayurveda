import { useState } from 'react';
import { Link } from 'react-router-dom';
import { checkIsoDate } from '@store/core';
import { TableCardSkeleton } from '../components/Skeleton';
import {
  DIFFERENCE_KINDS,
  DIFFERENCE_LABELS,
  reconciliationErrorMessage,
  useReconciliation,
  useRunReconciliation,
  yesterdayIst,
  type ReconciliationDifference,
  type ReconciliationTotals,
} from '../lib/reconciliation-api';

/**
 * Payment reconciliation (BRF-06): the gateway's payments and refunds for one IST day against the
 * store's own records, every night at 02:30 for the day before. Reached from the dashboard.
 */

/** Exact to the paisa: a reconciliation that rounds to the rupee can hide the difference. */
const money = (paise: number | null) =>
  paise === null ? '—' : (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

const dayLabel = (date: string) =>
  new Date(`${date}T00:00:00+05:30`).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="card" style={{ padding: '16px 18px' }}>
      <div className="muted" style={{ fontSize: 10.5, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.12em' }}>
        {label}
      </div>
      <div className="tabular" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
        {value}
      </div>
      <div className="muted tabular" style={{ fontSize: 12.5, marginTop: 2 }}>
        {sub}
      </div>
    </div>
  );
}

function Totals({ side, t }: { side: string; t: ReconciliationTotals }) {
  return (
    <>
      <Stat label={`Captured · ${side}`} value={money(t.capturedAmount)} sub={`${t.payments} payment(s)`} />
      <Stat label={`Refunded · ${side}`} value={money(t.refundedAmount)} sub={`${t.refunds} refund(s)`} />
    </>
  );
}

function Side({ amount, status }: { amount: number | null; status: string | null }) {
  if (amount === null && status === null) return <span className="muted">Not found</span>;
  return (
    <>
      <span className="tabular">{money(amount)}</span>
      {status && <div className="muted">{status.replace(/_/g, ' ')}</div>}
    </>
  );
}

function DifferenceRow({ d }: { d: ReconciliationDifference }) {
  const meta = DIFFERENCE_LABELS[d.kind];
  return (
    <tr>
      <td style={{ whiteSpace: 'normal' }}>
        <b>{meta.label}</b>
        <div className="muted">{d.note ? `${meta.help} (${d.note})` : meta.help}</div>
      </td>
      <td>
        {/* consultation (client module, see CONSULTATION.md): consultation payments have no order page */}
        {d.orderNumber?.startsWith('CONSULT-') ? <span className="muted">{d.orderNumber}</span> : (
        <>
        {/* yoga (client module, see YOGA.md): course payments have no order page */}
        {d.orderId && !d.orderNumber?.startsWith('YOGA-') ? (
          <Link to={`/orders/${d.orderId}`} style={{ textDecoration: 'underline' }}>
            {d.orderNumber ?? 'View order'}
          </Link>
        ) : (
          <span className="muted">{d.orderNumber ?? '—'}</span>
        )}
        </>
        )}{/* consultation (client module, see CONSULTATION.md) */}
      </td>
      <td>
        <code style={{ fontSize: 12 }}>{d.refundId ?? d.paymentId ?? '—'}</code>
        {d.refundId && d.paymentId && <div className="muted">for {d.paymentId}</div>}
        {!d.refundId && d.gatewayOrderId && <div className="muted">{d.gatewayOrderId}</div>}
      </td>
      <td>
        <Side amount={d.gatewayAmount} status={d.gatewayStatus} />
      </td>
      <td>
        <Side amount={d.dbAmount} status={d.dbStatus} />
      </td>
    </tr>
  );
}

export default function Reconciliation() {
  const now = new Date();
  const maxDate = yesterdayIst(now);
  const minDate = yesterdayIst(new Date(now.getTime() - 365 * 86_400_000));
  const [date, setDate] = useState(maxDate);
  // What the date box holds while it is typed; `date` (the day fetched) moves only to a valid day.
  const [draft, setDraft] = useState(maxDate);
  const [dateErr, setDateErr] = useState('');
  const { data, isLoading, error } = useReconciliation(date);
  const run = useRunReconciliation();
  const report = data?.report ?? null;
  const flagged = report ? DIFFERENCE_KINDS.filter((k) => report.counts[k] > 0) : [];

  return (
    <>
      <div className="topbar">
        <h1>Payment reconciliation</h1>
        <div className="topbar-actions">
          <label className="sr-only" htmlFor="reconciliation-date">
            Day to reconcile (IST)
          </label>
          <input
            id="reconciliation-date"
            className="input"
            type="date"
            value={draft}
            min={minDate}
            max={maxDate}
            aria-invalid={dateErr ? true : undefined}
            aria-describedby={dateErr ? 'reconciliation-date-err' : undefined}
            onChange={(e) => {
              const v = e.target.value;
              setDraft(v);
              // Yesterday at the latest, a year back at the earliest: the days a report can exist for.
              const problem = v ? checkIsoDate(v, { min: minDate, max: maxDate }) : null;
              setDateErr(problem ?? '');
              if (v && !problem) {
                run.reset();
                setDate(v);
              }
            }}
            style={{ width: 'auto' }}
          />
          {dateErr && (
            <span id="reconciliation-date-err" className="err-inline" role="alert" style={{ marginTop: 0 }}>
              {dateErr}
            </span>
          )}
          <button
            className="btn btn-primary"
            disabled={run.isPending || isLoading || data?.configured === false}
            onClick={() => run.mutate(date)}
          >
            {run.isPending ? 'Running…' : 'Run now'}
          </button>
        </div>
      </div>

      <p className="muted" style={{ marginTop: 0 }}>
        {dayLabel(date)}, midnight to midnight IST: the payment gateway’s captured payments and refunds against the
        store’s own records. Runs every night at 02:30 for the day before.
      </p>

      {run.error && (
        <div className="err" role="alert">
          {reconciliationErrorMessage(run.error)}
        </div>
      )}
      {error && !isLoading && (
        <div className="err" role="alert">
          {reconciliationErrorMessage(error)}
        </div>
      )}

      {isLoading && (
        <TableCardSkeleton headers={['Difference', 'Order', 'Gateway reference', 'Gateway', 'Store']} rows={4} />
      )}

      {!isLoading && data && !report && (
        <div className="card" style={{ padding: 20 }}>
          <p style={{ margin: 0 }}>
            {data.configured
              ? 'No report for this day yet.'
              : 'The payment gateway is not configured, so there is nothing to reconcile.'}
          </p>
        </div>
      )}

      {report && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <Totals side="gateway" t={report.gateway} />
            <Totals side="store" t={report.database} />
          </div>

          <div className="card" style={{ padding: '14px 18px', marginBottom: 16 }} aria-live="polite">
            {report.totalDifferences === 0 ? (
              <span className="badge active">Everything matches</span>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <b>
                  {report.totalDifferences} difference{report.totalDifferences === 1 ? '' : 's'}
                </b>
                {flagged.map((k) => (
                  <span key={k} className="badge failed" title={DIFFERENCE_LABELS[k].help}>
                    {DIFFERENCE_LABELS[k].label} · {report.counts[k]}
                  </span>
                ))}
              </div>
            )}
          </div>

          {report.differences.length > 0 && (
            <div className="card">
              <table>
                <caption className="sr-only">Differences for {dayLabel(date)}</caption>
                <thead>
                  <tr>
                    <th scope="col">Difference</th>
                    <th scope="col">Order</th>
                    <th scope="col">Gateway reference</th>
                    <th scope="col">Gateway</th>
                    <th scope="col">Store</th>
                  </tr>
                </thead>
                <tbody>
                  {report.differences.map((d, i) => (
                    <DifferenceRow key={`${d.kind}:${d.refundId ?? d.paymentId ?? d.orderId ?? i}:${i}`} d={d} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="muted" style={{ fontSize: 12.5, marginTop: 12 }}>
            {report.truncated &&
              `Showing the first ${report.differences.length} of ${report.totalDifferences} differences. `}
            Checked {new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.
          </p>
        </>
      )}
    </>
  );
}
