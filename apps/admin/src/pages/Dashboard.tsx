import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ArrowRight, ChartColumn, Table2, TrendingDown, TrendingUp } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { checkIsoDate, isRealIsoDate } from '@store/core';
import { Skel } from '../components/Skeleton';
import { ConsultationFeeMix } from './consultation/ConsultationFeeMix'; // consultation (client module, see CONSULTATION.md)
import {
  MAX_REPORT_DAYS,
  RANGE_PRESETS,
  addDays,
  daysInclusive,
  formatDay,
  formatRange,
  istToday,
  presetRange,
  useReportSummary,
  type RangePreset,
  type ReportSummary,
} from '../lib/reports-api';
import { useFeatureFlags } from '../lib/queries';
import './dashboard.css';

/**
 * Sales and stock dashboard (ADM-07). Every figure comes from one call,
 * GET /v1/admin/reports/summary (docs/store-operations.md §5); the range lives in the URL
 * (`?range=7d`, or `?range=custom&from=&to=`) so a view can be bookmarked or shared.
 */

// ---------- formatting ----------

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inrCompact = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });

/** Paise as whole rupees: ₹1,23,456 (negative as −₹1,200). */
function money(paise: number): string {
  const r = Math.round(paise / 100);
  return `${r < 0 ? '−' : ''}₹${inr.format(Math.abs(r))}`;
}

/** Rupees, compact for axes: ₹12K, ₹1.5L. */
function rupeesCompact(rupees: number): string {
  return `${rupees < 0 ? '−' : ''}₹${inrCompact.format(Math.abs(rupees))}`;
}

const count = (n: number) => inr.format(n);

/** Share of `part` in `whole` as a percentage, or null when there is no whole. */
function pctOf(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

function pctLabel(p: number | null): string {
  if (p == null) return '—';
  return `${p >= 10 || p === 0 ? Math.round(p) : p.toFixed(1)}%`;
}

// ---------- range ----------

function isPreset(v: string | null): v is RangePreset {
  return RANGE_PRESETS.some((p) => p.id === v);
}

function useRange() {
  const [params, setParams] = useSearchParams();
  const today = istToday();
  const raw = params.get('range');
  const preset: RangePreset = isPreset(raw) ? raw : '30d';
  let range = presetRange(preset === 'custom' ? '30d' : preset, today);
  if (preset === 'custom') {
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    // Only real dates from the URL; anything else falls back to the last 30 days.
    if (isRealIsoDate(from) && isRealIsoDate(to)) range = { from, to };
  }
  const choose = (next: RangePreset, custom?: { from: string; to: string }) => {
    const p = new URLSearchParams();
    if (next !== '30d') p.set('range', next);
    if (next === 'custom') {
      const c = custom ?? range;
      p.set('from', c.from);
      p.set('to', c.to);
    }
    setParams(p, { replace: true });
  };
  return { preset, ...range, today, choose };
}

// ---------- page ----------

export default function Dashboard() {
  const { preset, from, to, today, choose } = useRange();
  const q = useReportSummary(from, to);
  const data = q.data;
  const days = daysInclusive(from, to);
  const prevFrom = addDays(from, -days);
  const prevTo = addDays(from, -1);
  // The previous range's figures, held on screen (dimmed) while the new range loads.
  const stale = q.isPlaceholderData;

  return (
    <>
      {/* The range caption rides in the sticky bar, so the period stays named while scrolling. */}
      <div className="topbar">
        <div className="dash-title">
          <h1>Dashboard</h1>
          <p className="dash-range">
            <b>{formatRange(from, to)}</b>
            <span className="muted"> · compared with {formatRange(prevFrom, prevTo)} · IST</span>
          </p>
        </div>
        <div className="topbar-actions dash-actions">
          <div className="filters" role="group" aria-label="Date range">
            {RANGE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`btn ${preset === p.id ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={preset === p.id}
                onClick={() => choose(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>
          {preset === 'custom' && (
            <CustomRange key={`${from}:${to}`} from={from} to={to} today={today} onApply={(r) => choose('custom', r)} />
          )}
        </div>
      </div>

      <div className="dash">
        {q.error && <div className="err" role="alert">{errorText(q.error)}</div>}

        {data ? (
          <div className={`dash-body${stale ? ' is-stale' : ''}`} aria-busy={stale}>
            <SalesKpis data={data} />
            <SalesBreakdown data={data} />
            <DailyCard data={data} />
            <div className="dash-split">
              <TopProducts data={data} />
              <Funnel data={data} />
            </div>
            <Appointments data={data} />
            <Operations data={data} />
            <Stock data={data} />
          </div>
        ) : q.isLoading ? (
          <DashboardSkeleton />
        ) : null}
      </div>
    </>
  );
}

function errorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.startsWith('403')) return 'Reports are available to owners and managers.';
  if (msg.startsWith('400')) return `That date range is not valid. Choose up to ${MAX_REPORT_DAYS} days.`;
  return `Could not load the dashboard. ${msg}`;
}

// ---------- custom range ----------

function CustomRange({
  from,
  to,
  today,
  onApply,
}: {
  from: string;
  to: string;
  today: string;
  onApply: (r: { from: string; to: string }) => void;
}) {
  const [draft, setDraft] = useState({ from, to });
  // Both real dates, neither ahead of today (the shared date rule), in order, and within the report's span.
  const problem =
    !draft.from || !draft.to
      ? 'Choose both dates.'
      : (checkIsoDate(draft.from, { max: today }) ??
        checkIsoDate(draft.to, { max: today }) ??
        (draft.from > draft.to
          ? 'The start date is after the end date.'
          : daysInclusive(draft.from, draft.to) > MAX_REPORT_DAYS
            ? `Choose at most ${MAX_REPORT_DAYS} days.`
            : null));
  const changed = draft.from !== from || draft.to !== to;
  return (
    <form
      className="dash-custom"
      onSubmit={(e) => {
        e.preventDefault();
        if (!problem) onApply(draft);
      }}
    >
      <label>
        <span className="sr-only">From</span>
        <input
          className="input"
          type="date"
          value={draft.from}
          max={today}
          onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
        />
      </label>
      <span className="muted" aria-hidden="true">
        to
      </span>
      <label>
        <span className="sr-only">To</span>
        <input
          className="input"
          type="date"
          value={draft.to}
          max={today}
          onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
        />
      </label>
      <button className="btn btn-sm" type="submit" disabled={!!problem || !changed}>
        Apply
      </button>
      {problem && changed && <span className="err-inline">{problem}</span>}
    </form>
  );
}

// ---------- KPI tiles ----------

/** Change against the previous period. Every KPI here is better when it goes up. */
function Delta({ current, previous, format }: { current: number; previous: number; format: (n: number) => string }) {
  let dir: 'up' | 'down' | 'flat' = current > previous ? 'up' : current < previous ? 'down' : 'flat';
  let text: string;
  if (previous === 0) {
    text = current === 0 ? 'No change' : 'New';
  } else {
    const pct = Math.abs(((current - previous) / Math.abs(previous)) * 100);
    if (pct < 0.05) dir = 'flat';
    text = dir === 'flat' ? 'No change' : `${pct >= 10 ? Math.round(pct) : pct.toFixed(1)}%`;
  }
  const Arrow = dir === 'up' ? TrendingUp : dir === 'down' ? TrendingDown : null;
  const said = dir === 'up' ? 'Up' : dir === 'down' ? 'Down' : '';
  return (
    <span className="dash-delta-row">
      <span className={`dash-delta is-${dir}`}>
        {Arrow && <Arrow size={14} aria-hidden="true" />}
        {said && <span className="sr-only">{said} </span>}
        {text}
      </span>
      <span className="muted">from {format(previous)}</span>
    </span>
  );
}

function Kpi({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="dash-kpi">
      <span className="dash-kpi-label">{label}</span>
      <span className="dash-kpi-value">{value}</span>
      {children}
    </div>
  );
}

function SalesKpis({ data }: { data: ReportSummary }) {
  const { sales, previous } = data;
  return (
    <section className="dash-kpis" aria-label="Sales">
      <Kpi label="Net sales" value={money(sales.netAmount)}>
        <Delta current={sales.netAmount} previous={previous.netAmount} format={money} />
      </Kpi>
      <Kpi label="Orders" value={count(sales.orders)}>
        <Delta current={sales.orders} previous={previous.orders} format={count} />
      </Kpi>
      <Kpi label="Average order value" value={money(sales.aovAmount)}>
        <Delta current={sales.aovAmount} previous={previous.aovAmount} format={money} />
      </Kpi>
    </section>
  );
}

function SalesBreakdown({ data }: { data: ReportSummary }) {
  const { sales } = data;
  const prepaidShare = pctOf(sales.prepaidOrders, sales.prepaidOrders + sales.codOrders);
  const rows: [string, string][] = [
    ['Gross sales', money(sales.grossAmount)],
    ['Refunds', sales.refundedAmount ? `−${money(sales.refundedAmount)}` : money(0)],
    ['Units sold', count(sales.units)],
    ['Tax', money(sales.taxAmount)],
    ['Discounts', money(sales.discountAmount)],
    ['Shipping', money(sales.shippingAmount)],
  ];
  return (
    <section className="card dash-breakdown" aria-label="Sales breakdown">
      <dl className="dash-figures">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="dash-mix">
        <div className="dash-mix-head">
          <span>Payment method</span>
          <span className="muted">
            Prepaid {count(sales.prepaidOrders)} · COD {count(sales.codOrders)}
          </span>
        </div>
        <div
          className="dash-meter"
          role="img"
          aria-label={
            prepaidShare == null
              ? 'No orders in this period'
              : `Prepaid ${pctLabel(prepaidShare)} of orders, cash on delivery ${pctLabel(100 - prepaidShare)}`
          }
        >
          {prepaidShare != null && prepaidShare > 0 && <span style={{ width: `${prepaidShare}%` }} />}
        </div>
        <div className="dash-mix-foot muted">
          {prepaidShare == null ? 'No orders in this period' : `${pctLabel(prepaidShare)} prepaid`}
        </div>
      </div>
    </section>
  );
}

// ---------- daily chart ----------

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(Math.floor(el.getBoundingClientRect().width));
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w != null) setWidth(Math.floor(w));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round axis bounds (always including zero) and about four even steps; `integer` keeps steps whole. */
function niceScale(min: number, max: number, integer = false) {
  let lo = Math.min(0, min);
  let hi = Math.max(0, max);
  if (hi === lo) hi = lo + (integer ? 4 : 1000);
  const raw = (hi - lo) / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  let step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  if (integer) step = Math.max(1, Math.ceil(step));
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

const M = { left: 60, right: 14 };
const NET = { top: 12, plot: 150, bottom: 8 };
const ORD = { top: 10, plot: 64, bottom: 26 };

function DailyCard({ data }: { data: ReportSummary }) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const empty = data.daily.every((d) => d.netAmount === 0 && d.orders === 0);
  return (
    <section className="card dash-card" aria-labelledby="dash-daily-title">
      <header className="dash-card-head">
        <div>
          <h2 id="dash-daily-title">Net sales and orders by day</h2>
          <p className="muted">Net sales are the day’s order totals less refunds made that day.</p>
        </div>
        <div className="filters" role="group" aria-label="View">
          {(['chart', 'table'] as const).map((v) => (
            <button
              key={v}
              type="button"
              className={`btn ${view === v ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {v === 'chart' ? <ChartColumn size={14} aria-hidden="true" /> : <Table2 size={14} aria-hidden="true" />}
              {v === 'chart' ? 'Chart' : 'Table'}
            </button>
          ))}
        </div>
      </header>
      {view === 'chart' ? <DailyCharts daily={data.daily} empty={empty} /> : <DailyTable daily={data.daily} />}
    </section>
  );
}

function DailyTable({ daily }: { daily: ReportSummary['daily'] }) {
  return (
    <div className="dash-tablewrap">
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Net sales</th>
            <th>Orders</th>
          </tr>
        </thead>
        <tbody>
          {daily.map((d) => (
            <tr key={d.date}>
              <td>{formatDay(d.date, true)}</td>
              <td className="tabular">{money(d.netAmount)}</td>
              <td className="tabular">{count(d.orders)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Column path with a 4px rounded top, square at the baseline. */
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  if (r < 1) return `M${x},${y + h}V${y}H${x + w}V${y + h}Z`;
  return `M${x},${y + h}V${y + r}A${r},${r} 0 0 1 ${x + r},${y}H${x + w - r}A${r},${r} 0 0 1 ${x + w},${y + r}V${y + h}Z`;
}

/**
 * Small multiples on one time axis: net sales as a line (it can dip below zero on a day of
 * refunds) and orders as columns, two charts rather than two y-scales on one. One crosshair
 * and one tooltip serve both; with focus, the arrow keys step through the days.
 */
function DailyCharts({ daily, empty }: { daily: ReportSummary['daily']; empty: boolean }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = daily.length;
  const last = n - 1;
  const plotW = Math.max(0, width - M.left - M.right);
  const band = n > 0 ? plotW / n : 0;
  const xAt = (i: number) => M.left + band * (i + 0.5);

  const netRupees = daily.map((d) => d.netAmount / 100);
  const net = niceScale(Math.min(0, ...netRupees), Math.max(0, ...netRupees));
  const ord = niceScale(0, Math.max(0, ...daily.map((d) => d.orders)), true);
  const yNet = (v: number) => NET.top + NET.plot - ((v - net.lo) / (net.hi - net.lo)) * NET.plot;
  const yOrd = (v: number) => ORD.top + ORD.plot - ((v - ord.lo) / (ord.hi - ord.lo)) * ORD.plot;

  const line = netRupees.map((v, i) => `${i ? 'L' : 'M'}${xAt(i)},${yNet(v)}`).join('');
  const area =
    n > 0
      ? `M${xAt(0)},${yNet(0)}${netRupees.map((v, i) => `L${xAt(i)},${yNet(v)}`).join('')}L${xAt(last)},${yNet(0)}Z`
      : '';
  // Thin columns that never fill their slot, with at least a 2px gap between neighbours.
  const barW = Math.max(1, Math.min(24, band * 0.62, band - 2));

  const labelStep = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 72))));
  const xLabels = daily.map((d, i) => ({ i, date: d.date })).filter(({ i }) => i % labelStep === 0);

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (!band) return;
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left - M.left;
    setHover(Math.min(last, Math.max(0, Math.floor(x / band))));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const cur = hover ?? last;
    const next =
      e.key === 'ArrowLeft'
        ? cur - 1
        : e.key === 'ArrowRight'
          ? cur + 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next == null) return;
    e.preventDefault();
    setHover(Math.min(last, Math.max(0, next)));
  };

  const h = hover != null ? daily[hover] : undefined;
  const tipLeft = hover != null ? Math.min(Math.max(xAt(hover), 90), Math.max(90, width - 90)) : 0;

  return (
    <div
      ref={ref}
      className="dash-chart"
      tabIndex={0}
      role="group"
      aria-label="Net sales and orders by day. Use the left and right arrow keys to read each day, or switch to the table."
      onPointerMove={pick}
      onPointerLeave={() => setHover(null)}
      onFocus={() => setHover((v) => v ?? last)}
      onBlur={() => setHover(null)}
      onKeyDown={onKey}
    >
      {width > 0 && (
        <>
          <div className="dash-chart-label">Net sales</div>
          <svg width={width} height={NET.top + NET.plot + NET.bottom} aria-hidden="true">
            {net.ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? 'dash-axis' : 'dash-grid'} x1={M.left} x2={width - M.right} y1={yNet(t)} y2={yNet(t)} />
                <text className="dash-tick" x={M.left - 8} y={yNet(t)} dy="0.32em" textAnchor="end">
                  {rupeesCompact(t)}
                </text>
              </g>
            ))}
            {hover != null && (
              <line className="dash-cross" x1={xAt(hover)} x2={xAt(hover)} y1={NET.top} y2={NET.top + NET.plot} />
            )}
            {!empty && (
              <>
                <path className="dash-area" d={area} />
                <path className="dash-line" d={line} />
                <circle className="dash-dot" cx={xAt(last)} cy={yNet(netRupees[last] ?? 0)} r={4} />
                {hover != null && hover !== last && (
                  <circle className="dash-dot" cx={xAt(hover)} cy={yNet(netRupees[hover] ?? 0)} r={4} />
                )}
              </>
            )}
          </svg>
          <div className="dash-chart-label">Orders</div>
          <svg width={width} height={ORD.top + ORD.plot + ORD.bottom} aria-hidden="true">
            {ord.ticks.map((t) => (
              <g key={t}>
                <line className={t === 0 ? 'dash-axis' : 'dash-grid'} x1={M.left} x2={width - M.right} y1={yOrd(t)} y2={yOrd(t)} />
                <text className="dash-tick" x={M.left - 8} y={yOrd(t)} dy="0.32em" textAnchor="end">
                  {count(t)}
                </text>
              </g>
            ))}
            {hover != null && (
              <line className="dash-cross" x1={xAt(hover)} x2={xAt(hover)} y1={ORD.top} y2={ORD.top + ORD.plot} />
            )}
            {daily.map((d, i) => {
              if (d.orders <= 0) return null;
              const top = yOrd(d.orders);
              return (
                <path
                  key={d.date}
                  className={`dash-col${hover === i ? ' is-hover' : ''}`}
                  d={columnPath(xAt(i) - barW / 2, top, barW, yOrd(0) - top)}
                />
              );
            })}
            {xLabels.map(({ i, date }) => (
              <text
                key={date}
                className="dash-tick"
                x={xAt(i)}
                y={ORD.top + ORD.plot + 17}
                textAnchor={xAt(i) + 28 > width ? 'end' : 'middle'}
              >
                {formatDay(date)}
              </text>
            ))}
          </svg>
          {empty && <div className="dash-chart-empty">No sales in this period</div>}
          {h && (
            <div className="dash-tip" style={{ left: tipLeft }} aria-live="polite">
              <div className="dash-tip-date">{formatDay(h.date, true)}</div>
              <div className="dash-tip-row">
                <b>{money(h.netAmount)}</b>
                <span>Net sales</span>
              </div>
              <div className="dash-tip-row">
                <b>{count(h.orders)}</b>
                <span>{h.orders === 1 ? 'Order' : 'Orders'}</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ---------- top products + funnel ----------

function TopProducts({ data }: { data: ReportSummary }) {
  const top = data.topProducts;
  const max = Math.max(0, ...top.map((p) => p.netAmount));
  return (
    <section className="card dash-card" aria-labelledby="dash-top-title">
      <header className="dash-card-head">
        <div>
          <h2 id="dash-top-title">Top products</h2>
          <p className="muted">By sales after discounts</p>
        </div>
      </header>
      {top.length === 0 ? (
        <p className="dash-empty muted">No products sold in this period.</p>
      ) : (
        <table className="dash-top">
          <thead>
            <tr>
              <th>Product</th>
              <th>Units</th>
              <th>Sales</th>
            </tr>
          </thead>
          <tbody>
            {top.map((p) => (
              <tr key={p.productId}>
                <td>
                  <Link className="dash-top-name" to={`/products/${p.productId}`}>
                    {p.title}
                  </Link>
                  <span className="dash-rank" aria-hidden="true">
                    {max > 0 && p.netAmount > 0 && <span style={{ width: `${(p.netAmount / max) * 100}%` }} />}
                  </span>
                </td>
                <td className="tabular">{count(p.units)}</td>
                <td className="tabular">{money(p.netAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Funnel({ data }: { data: ReportSummary }) {
  const { cartsCreated, checkoutsStarted, ordersPaid } = data.funnel;
  const max = Math.max(cartsCreated, checkoutsStarted, ordersPaid, 0);
  const rate = (part: number, whole: number, of: string) => {
    const p = pctOf(part, whole);
    return p == null ? null : `${pctLabel(p)} of ${of}`;
  };
  const steps: { label: string; value: number; note: string | null }[] = [
    { label: 'Carts created', value: cartsCreated, note: null },
    { label: 'Checkouts started', value: checkoutsStarted, note: rate(checkoutsStarted, cartsCreated, 'carts') },
    { label: 'Paid orders', value: ordersPaid, note: rate(ordersPaid, checkoutsStarted, 'checkouts') },
  ];
  const overall = pctOf(ordersPaid, cartsCreated);
  return (
    <section className="card dash-card" aria-labelledby="dash-funnel-title">
      <header className="dash-card-head">
        <div>
          <h2 id="dash-funnel-title">Conversion</h2>
          <p className="muted">Counted within the period. Store visits are in your analytics.</p>
        </div>
      </header>
      <ol className="dash-funnel">
        {steps.map((s) => (
          <li key={s.label}>
            <div className="dash-funnel-head">
              <span>{s.label}</span>
              <b>{count(s.value)}</b>
            </div>
            <div className="dash-meter" aria-hidden="true">
              {max > 0 && s.value > 0 && <span style={{ width: `${(s.value / max) * 100}%` }} />}
            </div>
            {s.note && <div className="dash-funnel-note muted">{s.note}</div>}
          </li>
        ))}
      </ol>
      <p className="dash-funnel-total">
        {overall == null ? (
          <span className="muted">No carts in this period.</span>
        ) : (
          <>
            <b>{pctLabel(overall)}</b> <span className="muted">of carts became paid orders</span>
          </>
        )}
      </p>
    </section>
  );
}

// ---------- operations + stock ----------

function Tile({
  to,
  label,
  value,
  hint,
  tone,
}: {
  to: string;
  label: string;
  value: string;
  hint: string;
  tone?: 'warn' | 'alert';
}) {
  return (
    <Link className={`dash-tile${tone ? ` is-${tone}` : ''}`} to={to}>
      <span className="dash-tile-label">
        {tone && <span className="dash-tile-dot" aria-hidden="true" />}
        {label}
      </span>
      <span className="dash-tile-value">{value}</span>
      <span className="dash-tile-hint">{hint}</span>
    </Link>
  );
}

function Operations({ data }: { data: ReportSummary }) {
  const o = data.operations;
  const { data: flags } = useFeatureFlags();
  const prescriptionsOn = !!flags?.some((f) => f.key === 'prescriptions' && f.enabled);
  return (
    <section aria-labelledby="dash-ops-title">
      <div className="dash-section-head">
        <h2 className="dash-section-title" id="dash-ops-title">
          To do now
        </h2>
        <Link className="dash-reco" to="/reconciliation">
          Payment reconciliation
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="dash-tiles">
        <Tile
          to="/orders"
          label="Orders to fulfil"
          value={count(o.toFulfil)}
          hint="Confirmed and not yet shipped"
          tone={o.toFulfil > 0 ? 'warn' : undefined}
        />
        <Tile
          to="/returns"
          label="Open returns"
          value={count(o.returnsOpen)}
          hint="Requested, on the way back or awaiting refund"
          tone={o.returnsOpen > 0 ? 'warn' : undefined}
        />
        {/* Only a store taking bookings has the block at all; the list page opens on its "New" filter. */}
        {data.appointments && (
          <Tile
            to="/appointments"
            label="Appointment requests to answer"
            value={count(data.appointments.waiting.count)}
            hint={waitingHint(data.appointments.waiting.oldestHours)}
            tone={data.appointments.waiting.count > 0 ? 'warn' : undefined}
          />
        )}
        {/* Only stores with prescription checks turned on ever have any; at zero the tile stays out of the way. */}
        {o.prescriptionsPending > 0 && prescriptionsOn && (
          <Tile
            to="/prescriptions"
            label="Prescriptions to review"
            value={count(o.prescriptionsPending)}
            hint="Waiting for approval"
            tone="warn"
          />
        )}
      </div>
    </section>
  );
}

function Stock({ data }: { data: ReportSummary }) {
  const s = data.stock;
  return (
    <section aria-labelledby="dash-stock-title">
      <h2 className="dash-section-title" id="dash-stock-title">
        Stock today
      </h2>
      <div className="dash-tiles">
        <Tile
          to="/inventory"
          label="Stock value"
          value={money(s.valueAmount)}
          hint="On hand at cost price; items with no cost price are left out"
        />
        <Tile
          to="/inventory?status=low"
          label="Low stock"
          value={count(s.lowStock)}
          hint="At or below the low-stock level"
          tone={s.lowStock > 0 ? 'warn' : undefined}
        />
        <Tile
          to="/inventory?status=out"
          label="Out of stock"
          value={count(s.outOfStock)}
          hint="Nothing available to sell"
          tone={s.outOfStock > 0 ? 'alert' : undefined}
        />
        <Tile
          to="/inventory/batches?state=expiring"
          label="Expiring soon"
          value={count(s.expiringSoon)}
          hint="Batches near their expiry date"
          tone={s.expiringSoon > 0 ? 'warn' : undefined}
        />
        <Tile
          to="/inventory/batches?state=expired"
          label="Expired"
          value={count(s.expired)}
          hint="Batches past expiry still on hand"
          tone={s.expired > 0 ? 'alert' : undefined}
        />
      </div>
    </section>
  );
}

// ---------- appointments ----------

/** Hours as people say them: "35 min", "3.5 h", "26 h", "2.5 d"; "—" when there is nothing to measure. */
function hoursLabel(h: number | null): string {
  if (h == null) return '—';
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 10) return `${h.toFixed(1).replace(/\.0$/, '')} h`;
  if (h < 72) return `${Math.round(h)} h`;
  return `${(h / 24).toFixed(1).replace(/\.0$/, '')} d`;
}

function waitingHint(oldestHours: number | null): string {
  return oldestHours == null ? 'Nothing waiting for a reply' : `Waiting for a reply · oldest ${hoursLabel(oldestHours)}`;
}

/** Labelled counts with meters against the largest, drawn as the conversion card draws its steps. */
function MeterList({ items, empty }: { items: { label: string; value: number; note?: string | null }[]; empty: string }) {
  const max = Math.max(0, ...items.map((i) => i.value));
  if (items.every((i) => i.value === 0)) return <p className="dash-empty muted">{empty}</p>;
  return (
    <ol className="dash-funnel">
      {items.map((s) => (
        <li key={s.label}>
          <div className="dash-funnel-head">
            <span>{s.label}</span>
            <b>{count(s.value)}</b>
          </div>
          <div className="dash-meter" aria-hidden="true">
            {max > 0 && s.value > 0 && <span style={{ width: `${(s.value / max) * 100}%` }} />}
          </div>
          {s.note && <div className="dash-funnel-note muted">{s.note}</div>}
        </li>
      ))}
    </ol>
  );
}

/**
 * Bookings, enquiries and call-backs for the period: how many came in and from where, what happened
 * to them, how fast staff answered, the coming week's visits and how patients heard of the clinic.
 * Absent for a store that takes no bookings.
 */
function Appointments({ data }: { data: ReportSummary }) {
  const a = data.appointments;
  if (!a) return null;
  const o = a.outcomes;
  // Reached a confirmed booking, whatever happened to it afterwards.
  const confirmed = o.confirmed + o.completed + o.noShow;
  // Visits whose day has passed with a known result.
  const due = o.completed + o.noShow;
  const share = (part: number) => {
    const p = pctOf(part, a.requests);
    return p == null ? null : `${pctLabel(p)} of requests`;
  };
  return (
    <section className="dash-appts" aria-labelledby="dash-appt-title">
      <div className="dash-section-head">
        <h2 className="dash-section-title" id="dash-appt-title">
          Appointments
        </h2>
        <Link className="dash-reco" to="/appointments">
          All appointments
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <div className="dash-kpis is-4" aria-label="Appointment figures">
        <Kpi label="Requests" value={count(a.requests)}>
          <Delta current={a.requests} previous={a.previousRequests} format={count} />
        </Kpi>
        <Kpi label="Confirmed" value={pctLabel(pctOf(confirmed, a.requests))}>
          <span className="muted">
            {count(confirmed)} of {count(a.requests)} requests
          </span>
        </Kpi>
        <Kpi label="No-shows" value={pctLabel(pctOf(o.noShow, due))}>
          <span className="muted">
            {count(o.noShow)} of {count(due)} visits due
          </span>
        </Kpi>
        <Kpi label="Median reply time" value={hoursLabel(a.response.medianHours)}>
          <span className="muted">
            {a.response.actioned > 0
              ? `${pctLabel(pctOf(a.response.within24h, a.response.actioned))} answered within a day`
              : 'No request answered yet'}
          </span>
        </Kpi>
      </div>
      <div className="dash-split">
        <section className="card dash-card" aria-labelledby="dash-appt-req-title">
          <header className="dash-card-head">
            <div>
              <h2 id="dash-appt-req-title">Requests in this period</h2>
              <p className="muted">Where they came from, what they asked for, and what happened to them</p>
            </div>
          </header>
          <dl className="dash-figures is-flush">
            <div>
              <dt>Website form</dt>
              <dd>{count(a.bySource.website)}</dd>
            </div>
            <div>
              <dt>Website chat</dt>
              <dd>{count(a.bySource.chatbot)}</dd>
            </div>
            <div>
              <dt>WhatsApp</dt>
              <dd>{count(a.bySource.whatsapp)}</dd>
            </div>
            <div>
              <dt>Appointments</dt>
              <dd>{count(a.byKind.appointment)}</dd>
            </div>
            <div>
              <dt>Enquiries</dt>
              <dd>{count(a.byKind.enquiry)}</dd>
            </div>
            <div>
              <dt>Call-backs</dt>
              <dd>{count(a.byKind.callback)}</dd>
            </div>
          </dl>
          <h3 className="dash-subtitle">What happened to them</h3>
          <MeterList
            empty="No requests in this period."
            items={[
              { label: 'Waiting for a reply', value: o.new, note: share(o.new) },
              { label: 'Confirmed, visit ahead', value: o.confirmed, note: share(o.confirmed) },
              { label: 'Completed', value: o.completed, note: share(o.completed) },
              { label: 'Did not turn up', value: o.noShow, note: share(o.noShow) },
              { label: 'Cancelled', value: o.cancelled, note: share(o.cancelled) },
            ]}
          />
          {/* consultation (client module, see CONSULTATION.md) */}
          <ConsultationFeeMix appointments={a} />
        </section>
        <div className="dash-stack">
          <section className="card dash-card" aria-labelledby="dash-appt-next-title">
            <header className="dash-card-head">
              <div>
                <h2 id="dash-appt-next-title">Next 7 days</h2>
                <p className="muted">
                  {a.upcoming.total === 0
                    ? 'No confirmed visits ahead'
                    : `${count(a.upcoming.total)} confirmed ${a.upcoming.total === 1 ? 'visit' : 'visits'}, by clinic`}
                </p>
              </div>
            </header>
            <MeterList
              empty="Nothing confirmed for the coming week."
              items={a.upcoming.byLocation.map((l) => ({ label: l.location || 'No clinic chosen', value: l.count }))}
            />
          </section>
          <section className="card dash-card" aria-labelledby="dash-appt-heard-title">
            <header className="dash-card-head">
              <div>
                <h2 id="dash-appt-heard-title">How they heard about us</h2>
                <p className="muted">Answers given with this period's requests</p>
              </div>
            </header>
            <MeterList
              empty="No answers in this period."
              items={a.heardFrom.map((h) => ({ label: h.answer, value: h.count }))}
            />
          </section>
        </div>
      </div>
    </section>
  );
}

// ---------- loading ----------

function DashboardSkeleton() {
  return (
    <div className="dash-body" aria-busy="true" aria-label="Loading">
      <div className="dash-kpis">
        {[0, 1, 2].map((i) => (
          <div className="dash-kpi" key={i}>
            <Skel w="40%" h={10} />
            <Skel w="62%" h={26} style={{ marginTop: 6 }} />
            <Skel w="48%" h={10} style={{ marginTop: 4 }} />
          </div>
        ))}
      </div>
      <div className="card dash-card">
        <Skel w="30%" h={14} />
        <Skel w="100%" h={240} style={{ marginTop: 18, borderRadius: 10 }} />
      </div>
      <div className="dash-split">
        {[0, 1].map((i) => (
          <div className="card dash-card skel-stack" key={i}>
            <Skel w="36%" h={14} />
            {[0, 1, 2, 3, 4].map((r) => (
              <Skel key={r} w={`${92 - r * 9}%`} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
