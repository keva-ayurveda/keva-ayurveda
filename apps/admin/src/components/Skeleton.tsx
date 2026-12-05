import type { CSSProperties } from 'react';

/** Single shimmer block. Width/height come from the caller so it can mimic real content. */
export function Skel({ w, h, style }: { w?: number | string; h?: number | string; style?: CSSProperties }) {
  return <span className="skel skel-line" style={{ width: w ?? '100%', height: h ?? 11, ...style }} />;
}

/**
 * Placeholder rows rendered *inside the real <table>*, so the column widths and
 * header stay put and the swap to real data doesn't shift the layout.
 * `widths` lets each column shimmer at a believable length rather than all 100%.
 */
export function TableSkeleton({
  cols,
  rows = 6,
  widths,
}: {
  cols: number;
  rows?: number;
  widths?: (number | string)[];
}) {
  return (
    <tbody aria-hidden="true">
      {Array.from({ length: rows }).map((_, r) => (
        <tr className="skel-row" key={r}>
          {Array.from({ length: cols }).map((_, c) => (
            <td key={c}>
              <Skel w={widths?.[c] ?? (c === 0 ? '62%' : '70%')} />
              {c === 0 && <Skel w="34%" h={9} style={{ marginTop: 7, opacity: 0.65 }} />}
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

/** Whole-card placeholder for list pages that render a table inside `.card`. */
export function TableCardSkeleton({
  headers,
  rows = 6,
  widths,
}: {
  headers: string[];
  rows?: number;
  widths?: (number | string)[];
}) {
  return (
    <div className="card" aria-busy="true" aria-label="Loading">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <TableSkeleton cols={headers.length} rows={rows} widths={widths} />
      </table>
    </div>
  );
}

/**
 * Placeholder for icon + two-line list rows (the activity feed). Mirrors `.feed-item`'s grid so
 * the real rows drop straight into the same boxes rather than shunting the page on arrival.
 */
export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, r) => (
        <div className="feed-item skel-row" key={r} aria-hidden="true">
          <span className="skel" style={{ width: 30, height: 30, borderRadius: '50%' }} />
          <span className="feed-body">
            <Skel w={`${52 + ((r * 13) % 30)}%`} h={12} />
            <Skel w={`${30 + ((r * 17) % 24)}%`} h={10} style={{ marginTop: 7, opacity: 0.65 }} />
          </span>
          <Skel w={46} h={10} />
        </div>
      ))}
    </div>
  );
}

/** Generic stacked-lines placeholder for detail/form pages. */
export function BlockSkeleton({ lines = 4, className }: { lines?: number; className?: string }) {
  return (
    <div className={`card skel-stack${className ? ` ${className}` : ''}`} style={{ padding: 20 }} aria-busy="true">
      <Skel w="42%" h={15} />
      {Array.from({ length: lines }).map((_, i) => (
        <Skel key={i} w={i === lines - 1 ? '58%' : '100%'} />
      ))}
    </div>
  );
}

/** Two-column detail placeholder matching `.detail-grid`. */
export function DetailSkeleton() {
  return (
    <div className="detail-grid">
      <BlockSkeleton lines={6} />
      <BlockSkeleton lines={4} />
    </div>
  );
}
