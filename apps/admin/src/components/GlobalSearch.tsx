import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { BRAND_NAME } from '../lib/brand';

interface SearchResults {
  products: { id: string; title: string; handle: string; status: string }[];
  collections: { id: string; title: string; handle: string }[];
  orders: { id: string; orderNumber: string; email: string | null; phone: string | null; totalAmount: number; paymentStatus: string }[];
  customers: { id: string; fullName: string | null; email: string | null; phone: string | null }[];
}

interface FlatItem {
  key: string;
  group: string;
  to: string;
  label: string;
  sub?: string;
  badge?: string;
}

const inr = (p: number) => '₹' + Math.round(p / 100).toLocaleString('en-IN');

const SearchIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </svg>
);

export default function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const nav = useNavigate();

  // ⌘K / Ctrl+K toggles the palette anywhere in the admin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0);
    else {
      setQ('');
      setResults(null);
      setActive(0);
    }
  }, [open]);

  // Debounced search.
  useEffect(() => {
    if (!open) return;
    const query = q.trim();
    if (!query) {
      setResults(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      api
        .get<SearchResults>(`/v1/admin/search?q=${encodeURIComponent(query)}`)
        .then((r) => {
          setResults(r);
          setActive(0);
        })
        .catch(() => setResults(null))
        .finally(() => setLoading(false));
    }, 180);
    return () => clearTimeout(t);
  }, [q, open]);

  const flat = useMemo<FlatItem[]>(() => {
    if (!results) return [];
    return [
      ...results.products.map((p) => ({
        key: `p-${p.id}`,
        group: 'Products',
        to: `/products/${p.id}`,
        label: p.title,
        sub: p.handle,
        badge: p.status,
      })),
      ...results.collections.map((c) => ({
        key: `c-${c.id}`,
        group: 'Collections',
        to: `/collections/${c.id}`,
        label: c.title,
        sub: c.handle,
      })),
      ...results.orders.map((o) => ({
        key: `o-${o.id}`,
        group: 'Orders',
        to: `/orders/${o.id}`,
        label: o.orderNumber,
        sub: [o.email || o.phone, inr(o.totalAmount)].filter(Boolean).join(' · '),
        badge: o.paymentStatus.replace(/_/g, ' '),
      })),
      ...results.customers.map((c) => ({
        key: `u-${c.id}`,
        group: 'Customers',
        to: '/customers',
        label: c.fullName || c.email || 'Customer',
        sub: c.email || c.phone || undefined,
      })),
    ];
  }, [results]);

  const go = (to: string) => {
    setOpen(false);
    nav(to);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') setOpen(false);
    else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, flat.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter' && flat[active]) {
      e.preventDefault();
      go(flat[active].to);
    }
  };

  // Render groups in order while tracking the flat index for highlight/keyboard.
  let idx = -1;
  const groups = ['Products', 'Collections', 'Orders', 'Customers'] as const;

  return (
    <>
      <button type="button" className="gsearch-trigger" onClick={() => setOpen(true)}>
        {SearchIcon}
        <span>Search…</span>
        <kbd>⌘K</kbd>
      </button>

      {open && (
        <div className="gsearch-overlay" onMouseDown={() => setOpen(false)}>
          <div className="gsearch-panel" onMouseDown={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
            <div className="gsearch-input">
              {SearchIcon}
              <input
                ref={inputRef}
                value={q}
                maxLength={100}
                autoComplete="off"
                placeholder="Search products, collections, orders, customers…"
                onChange={(e) => setQ(e.target.value)}
              />
              {loading && <span className="gsearch-spin" aria-hidden="true" />}
            </div>

            <div className="gsearch-body">
              {!q.trim() ? (
                <div className="gsearch-hint">
                  <div className="gsearch-bigicon">{SearchIcon}</div>
                  Find anything in {BRAND_NAME}
                </div>
              ) : flat.length === 0 && !loading ? (
                <div className="gsearch-hint">No results for “{q.trim()}”</div>
              ) : (
                groups.map((g) => {
                  const items = flat.filter((f) => f.group === g);
                  if (!items.length) return null;
                  return (
                    <div className="gsearch-group" key={g}>
                      <div className="gsearch-glabel">{g}</div>
                      {items.map((it) => {
                        idx += 1;
                        const i = idx;
                        return (
                          <button
                            type="button"
                            key={it.key}
                            className={`gsearch-item ${i === active ? 'on' : ''}`}
                            onMouseEnter={() => setActive(i)}
                            onClick={() => go(it.to)}
                          >
                            <span className="gsearch-label">{it.label}</span>
                            {it.sub && <span className="gsearch-sub">{it.sub}</span>}
                            {it.badge && <span className={`badge ${it.badge}`}>{it.badge}</span>}
                          </button>
                        );
                      })}
                    </div>
                  );
                })
              )}
            </div>

            <div className="gsearch-foot">
              <span>
                <kbd>↑</kbd>
                <kbd>↓</kbd> navigate
              </span>
              <span>
                <kbd>↵</kbd> open
              </span>
              <span>
                <kbd>esc</kbd> close
              </span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
