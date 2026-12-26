import { useState } from 'react';
import { BadgePercent, Plus, X } from 'lucide-react';
import { VALIDATION_MESSAGES, checkDiscountCode, checkRupees, paiseFromRupees } from '@store/core';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { useDiscounts, useSaveDiscount, useToggleDiscount, type Discount } from '../lib/queries';
import { fieldAttrs, requiredText, flag, unflag } from '../lib/field-attrs';

/** A fixed discount is at least ₹1 (Razorpay's smallest payment is also ₹1). */
const MIN_FIXED_PAISE = 100;
/** A percentage, 0.01 to 100, as basis points. */
const MIN_PERCENT_BPS = 1;
const MAX_PERCENT_BPS = 10_000;
const PERCENT_MESSAGE = 'Enter a percentage from 0.01 to 100, with up to 2 decimals.';

/**
 * A percentage as typed ("10", "12.5") → basis points, or a message. It has the same shape as a
 * rupee amount (up to two decimals), so the shared money parser reads it; only the range differs.
 */
function checkPercent(text: string): { bps: number | null; problem: string | null } {
  if (!text.trim()) return { bps: null, problem: VALIDATION_MESSAGES.required };
  const bps = paiseFromRupees(text);
  if (bps === null || bps < MIN_PERCENT_BPS || bps > MAX_PERCENT_BPS) return { bps: null, problem: PERCENT_MESSAGE };
  return { bps, problem: null };
}

import { keepMeridiem } from '../components/inventory/format';

function valueLabel(d: Discount): string {
  if (d.type === 'percentage') return `${(d.value ?? 0) / 100}% off`;
  if (d.type === 'fixed_amount') return `₹${Math.round((d.value ?? 0) / 100)} off`;
  if (d.type === 'free_shipping') return 'Free shipping';
  return 'Buy X get Y';
}

// ---- IST (Asia/Kolkata, fixed UTC+5:30, no DST) date/time helpers ----
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Split a UTC ISO timestamp into IST calendar parts for <input type="date|time">. */
function toIstParts(iso: string | null): { date: string; time: string } {
  if (!iso) return { date: '', time: '' };
  const shifted = new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}
/** Combine an IST date (YYYY-MM-DD) + time (HH:MM) into a UTC ISO string. */
function istToIso(date: string, time: string): string | null {
  if (!date) return null;
  const d = new Date(`${date}T${time || '00:00'}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
const istFmt = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const fmtIst = (iso: string | null) => (iso ? keepMeridiem(istFmt.format(new Date(iso))) : null);

/**
 * The active window as words: "always", "From 17 Dec, 6:59 pm", "Until 31 Dec, 11:59 pm", or both ends with an arrow.
 * An open end is said, never shown as ∞ or a dash (Keva, 26 Dec 2026).
 */
function activeDates(startsAt: string | null, endsAt: string | null): string {
  const from = fmtIst(startsAt);
  const to = fmtIst(endsAt);
  if (from && to) return `${from} → ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Until ${to}`;
  return 'always';
}

/** Effective state accounting for the active window, not just the on/off flag. */
function effState(d: Discount): 'active' | 'scheduled' | 'expired' | 'off' {
  if (!d.isActive) return 'off';
  const now = Date.now();
  if (d.startsAt && new Date(d.startsAt).getTime() > now) return 'scheduled';
  if (d.endsAt && new Date(d.endsAt).getTime() < now) return 'expired';
  return 'active';
}
const badgeClass: Record<ReturnType<typeof effState>, string> = {
  active: 'active',
  scheduled: 'draft',
  expired: 'archived',
  off: 'archived',
};

export default function Discounts() {
  const { data: items = [], isLoading: loading, error: loadError } = useDiscounts();
  const saveDiscount = useSaveDiscount();
  const toggleDiscount = useToggleDiscount();
  const [err, setErr] = useState('');
  const [showForm, setShowForm] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState<Discount['type']>('percentage');
  const [value, setValue] = useState('10');
  const [prepaidOnly, setPrepaidOnly] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [hasEnd, setHasEnd] = useState(false);
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('23:59');

  function openNew() {
    const now = toIstParts(new Date().toISOString());
    setEditingId(null);
    setTitle('');
    setCode('');
    setType('percentage');
    setValue('10');
    setPrepaidOnly(false);
    setStartDate(now.date);
    setStartTime(now.time);
    setHasEnd(false);
    setEndDate(now.date);
    setEndTime('23:59');
    setErr('');
    setShowForm(true);
  }

  function openEdit(d: Discount) {
    const now = toIstParts(new Date().toISOString());
    const s = toIstParts(d.startsAt);
    const e = toIstParts(d.endsAt);
    setEditingId(d.id);
    setTitle(d.title);
    setCode(d.code ?? '');
    setType(d.type);
    setValue(String((d.value ?? 0) / 100));
    setPrepaidOnly(d.prepaidOnly);
    setStartDate(s.date || now.date);
    setStartTime(s.time || '00:00');
    setHasEnd(!!d.endsAt);
    setEndDate(e.date || s.date || now.date);
    setEndTime(e.time || '23:59');
    setErr('');
    setShowForm(true);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    const form = e.currentTarget;
    // The form is `noValidate`: the script-side rules are flagged on their controls first, then
    // checkValidity reports every broken control (native rule or flag) and lib/inline-validation
    // shows each message under its field.
    // A code is optional (blank means an automatic discount); when given it follows the shared rule.
    flag(form, 'code', editingId ? null : checkDiscountCode(code, { required: false }));
    // %→bps or ₹→paise; the API stores both as a whole number.
    let amount: number | null = null;
    if (type === 'percentage') {
      const pct = checkPercent(value);
      flag(form, 'value', pct.problem);
      amount = pct.bps;
    } else if (type === 'fixed_amount') {
      flag(form, 'value', checkRupees(value, { required: true, minPaise: MIN_FIXED_PAISE }));
      amount = paiseFromRupees(value);
    }
    const startsAt = istToIso(startDate, startTime);
    const endsAt = hasEnd ? istToIso(endDate, endTime) : null;
    const endsBeforeStart = !!endsAt && !!startsAt && new Date(endsAt).getTime() <= new Date(startsAt).getTime();
    flag(form, 'endDate', endsBeforeStart ? 'The end must be after the start.' : null);
    if (!form.checkValidity()) {
      form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
      return;
    }
    try {
      const payload = editingId
        ? { title: title.trim(), value: amount, prepaidOnly, startsAt, endsAt }
        : {
            title: title.trim(),
            code: code.trim() || null,
            method: code.trim() ? 'code' : 'automatic',
            type,
            value: amount,
            prepaidOnly,
            startsAt,
            endsAt,
          };
      await saveDiscount.mutateAsync({ id: editingId, payload });
      setShowForm(false);
    } catch (e2) {
      setErr(String(e2));
    }
  }

  async function toggle(d: Discount) {
    await toggleDiscount.mutateAsync(d);
  }

  const busy = saveDiscount.isPending;

  return (
    <>
      <div className="topbar">
        <h1>Discounts</h1>
        <button
          className="btn btn-primary"
          onClick={() => (showForm ? setShowForm(false) : openNew())}
        >
          {showForm ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
          {showForm ? 'Close' : 'New discount'}
        </button>
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}

      {showForm && (
        <form className="card" style={{ padding: 20, marginBottom: 16 }} onSubmit={submit} noValidate>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>
            {editingId ? 'Edit discount' : 'New discount'}
          </h3>
          <div className="row">
            <div className="field">
              <label>Title</label>
              <input
                className="input"
                {...requiredText}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            <div className="field">
              <label>Code (blank = automatic)</label>
              <input
                className="input"
                name="code"
                {...fieldAttrs.discountCode}
                value={code}
                onChange={(e) => {
                  unflag(e);
                  setCode(e.target.value.toUpperCase());
                }}
                placeholder="e.g. WELCOME10"
                disabled={!!editingId}
              />
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label>Type</label>
              <select
                value={type}
                onChange={(e) => {
                  // The value's range depends on the type, so a flag on it lapses with the change.
                  if (e.currentTarget.form) flag(e.currentTarget.form, 'value', null);
                  setType(e.target.value as Discount['type']);
                }}
                disabled={!!editingId}
              >
                <option value="percentage">Percentage</option>
                <option value="fixed_amount">Fixed amount</option>
                <option value="free_shipping">Free shipping</option>
              </select>
            </div>
            {type !== 'free_shipping' && (
              <div className="field">
                <label>{type === 'percentage' ? 'Percent %' : 'Amount ₹'}</label>
                {/* Both are "digits with up to two decimals", so both use the shared money attributes
                    (text + decimal keyboard); the percentage keeps its own message and range. */}
                <input
                  className="input"
                  name="value"
                  {...fieldAttrs.rupees}
                  {...(type === 'percentage' ? { 'data-message': PERCENT_MESSAGE } : {})}
                  required
                  value={value}
                  onChange={(e) => {
                    unflag(e);
                    setValue(e.target.value);
                  }}
                  placeholder={type === 'percentage' ? '10' : '100'}
                />
              </div>
            )}
            <div className="field">
              <label>Prepaid only</label>
              <select
                value={prepaidOnly ? 'yes' : 'no'}
                onChange={(e) => setPrepaidOnly(e.target.value === 'yes')}
              >
                <option value="no">No</option>
                <option value="yes">Yes</option>
              </select>
            </div>
          </div>

          {/* Active dates */}
          <div
            style={{ borderTop: '1px solid var(--border)', margin: '4px 0 16px', paddingTop: 16 }}
          >
            <h4 style={{ margin: '0 0 12px' }}>Active dates</h4>
            <div className="row">
              <div className="field">
                <label>Start date</label>
                <input
                  className="input"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    // The end is checked against the start, so its flag lapses when the start moves.
                    if (e.currentTarget.form) flag(e.currentTarget.form, 'endDate', null);
                    setStartDate(e.target.value);
                  }}
                  required
                />
              </div>
              <div className="field">
                <label>Start time (IST)</label>
                <input
                  className="input"
                  type="time"
                  value={startTime}
                  onChange={(e) => {
                    if (e.currentTarget.form) flag(e.currentTarget.form, 'endDate', null);
                    setStartTime(e.target.value);
                  }}
                  required
                />
              </div>
            </div>
            <label className="dt-check">
              <input
                type="checkbox"
                checked={hasEnd}
                onChange={(e) => setHasEnd(e.target.checked)}
              />
              Set end date
            </label>
            {hasEnd && (
              <div className="row" style={{ marginTop: 12 }}>
                <div className="field">
                  <label>End date</label>
                  <input
                    className="input"
                    name="endDate"
                    type="date"
                    min={startDate || undefined}
                    value={endDate}
                    onChange={(e) => {
                      unflag(e);
                      setEndDate(e.target.value);
                    }}
                    required
                  />
                </div>
                <div className="field">
                  <label>End time (IST)</label>
                  <input
                    className="input"
                    type="time"
                    value={endTime}
                    onChange={(e) => {
                      if (e.currentTarget.form) flag(e.currentTarget.form, 'endDate', null);
                      setEndTime(e.target.value);
                    }}
                    required
                  />
                </div>
              </div>
            )}
          </div>

          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Create discount'}
          </button>
        </form>
      )}

      {loading ? (
        <TableCardSkeleton
          headers={['Discount', 'Code', 'Value', 'Rules', 'Active dates', 'Used', 'Status', '']}
          rows={4}
        />
      ) : items.length === 0 ? (
        !loadError &&
        !showForm && (
          <EmptyState
            card
            icon={BadgePercent}
            title="No discounts yet"
            action={
              <button type="button" className="btn btn-primary" onClick={openNew}>
                <Plus size={16} aria-hidden="true" />
                Create a discount
              </button>
            }
          >
            Codes customers type at checkout, or automatic offers such as free shipping or a prepaid
            discount.
          </EmptyState>
        )
      ) : (
        <div className="card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Discount</th>
                  <th>Code</th>
                  <th>Value</th>
                  <th>Rules</th>
                  <th>Active dates</th>
                  <th className="num">Used</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((d) => {
                  const state = effState(d);
                  return (
                    <tr key={d.id}>
                      <td>
                        <span className="row-title">{d.title}</span>
                      </td>
                      <td>{d.code ?? <span className="muted">automatic</span>}</td>
                      <td>{valueLabel(d)}</td>
                      <td className="muted">
                        {[
                          d.prepaidOnly && 'prepaid only',
                          d.minSubtotalAmount && `min ₹${Math.round(d.minSubtotalAmount / 100)}`,
                        ]
                          .filter(Boolean)
                          .join(' · ') || '—'}
                      </td>
                      <td className="muted">{activeDates(d.startsAt, d.endsAt)}</td>
                      <td className="num">{d.usedCount}</td>
                      <td>
                        <span className={`badge ${badgeClass[state]}`}>
                          {state === 'off' ? 'Disabled' : state}
                        </span>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button className="btn btn-ghost btn-sm" onClick={() => openEdit(d)}>
                            Edit
                          </button>
                          <button className="btn btn-ghost btn-sm" onClick={() => void toggle(d)}>
                            {d.isActive ? 'Disable' : 'Enable'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
