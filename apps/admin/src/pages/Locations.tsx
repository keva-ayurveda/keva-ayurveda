import { useId, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { checkMachineKey, checkPhoneAny, checkPincode, checkText } from '@store/core';
import {
  inventoryErrorMessage,
  useCreateLocation,
  useLocations,
  useUpdateLocation,
  type Location,
  type LocationInput,
} from '../lib/inventory-api';
import { fieldAttrs, requiredText, flag, unflag } from '../lib/field-attrs';
import { TableCardSkeleton } from '../components/Skeleton';
import { useCanManageStock } from '../components/inventory/badges';
import Dialog from '../components/inventory/Dialog';
import { qty } from '../components/inventory/format';
import './inventory.css';

const COLS = ['Location', 'Status', 'SKUs', 'Units on hand', ''];

type InputAttrs = React.InputHTMLAttributes<HTMLInputElement> & { 'data-message'?: string };

/** The address lines and the shared attributes (@store/core) each is typed with. */
const ADDRESS_FIELDS: { key: string; label: string; attrs: InputAttrs; wide?: boolean }[] = [
  { key: 'line1', label: 'Address line 1', attrs: { ...fieldAttrs.line, autoComplete: 'address-line1' }, wide: true },
  { key: 'line2', label: 'Address line 2', attrs: { ...fieldAttrs.line, autoComplete: 'address-line2' }, wide: true },
  { key: 'city', label: 'City', attrs: { type: 'text', maxLength: 80, autoComplete: 'address-level2' } },
  { key: 'state', label: 'State', attrs: { type: 'text', maxLength: 80, autoComplete: 'address-level1' } },
  { key: 'pincode', label: 'PIN code', attrs: fieldAttrs.pincode },
  { key: 'phone', label: 'Phone', attrs: fieldAttrs.phone },
];

const NAME_MAX = 100;
/**
 * A location code is the shared machine-key rule, narrowed to what the API takes for a location
 * (apps/api/src/routes/admin-inventory.ts): no `.` or `:`, and at most 32 characters.
 */
const LOCATION_CODE_MAX = 32;
const LOCATION_CODE_MESSAGE = `Use letters, digits, hyphens or underscores, up to ${LOCATION_CODE_MAX} characters.`;
function checkLocationCode(value: string): string | null {
  const code = value.trim();
  if (!code) return null;
  if (checkMachineKey(code) || code.length > LOCATION_CODE_MAX || code.includes('.') || code.includes(':')) {
    return LOCATION_CODE_MESSAGE;
  }
  return null;
}

function addressLine(a: Record<string, string> | null): string {
  if (!a) return '';
  return [a.line1, a.line2, a.city, a.state, a.pincode].filter((x) => x && x.trim()).join(', ');
}

/** Stock locations: where units are held. Everyone can view; owner and manager edit. */
export default function Locations() {
  const canManage = useCanManageStock();
  const { data: items = [], isLoading, error } = useLocations();
  const update = useUpdateLocation();
  const [editing, setEditing] = useState<Location | 'new' | null>(null);
  const [busyId, setBusyId] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  function change(l: Location, input: LocationInput, done: string) {
    setErr('');
    setOk('');
    setBusyId(l.id);
    update.mutate(
      { id: l.id, input },
      {
        onSuccess: () => setOk(done),
        onError: (e) => setErr(`${l.name}: ${inventoryErrorMessage(e)}`),
        onSettled: () => setBusyId(''),
      },
    );
  }

  function deactivate(l: Location) {
    if (
      !confirm(
        `Deactivate ${l.name}? It stops taking receipts and transfers. It can only be deactivated once it holds no stock.`,
      )
    )
      return;
    change(l, { isActive: false }, `${l.name} deactivated.`);
  }

  const sorted = [...items].sort(
    (a, b) =>
      Number(b.isDefault) - Number(a.isDefault) ||
      Number(b.isActive) - Number(a.isActive) ||
      a.name.localeCompare(b.name),
  );

  return (
    <>
      <div className="topbar">
        <h1>Locations</h1>
        <div className="topbar-actions">
          <Link className="btn btn-ghost btn-icon" to="/inventory" aria-label="Back to Inventory" title="Back to Inventory">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          {canManage && (
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              + New location
            </button>
          )}
        </div>
      </div>

      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && (
        <div className="ok" role="status">
          {ok}
        </div>
      )}

      {error ? (
        <div className="err" role="alert">
          {inventoryErrorMessage(error)}
        </div>
      ) : isLoading ? (
        <TableCardSkeleton headers={COLS} rows={3} />
      ) : sorted.length === 0 ? (
        <div className="card inv-empty">
          <p>No locations yet.</p>
          <p className="muted">Stock is held at a location. Add the place where goods are kept.</p>
        </div>
      ) : (
        <div className="card">
          <table className="inv-table">
            <thead>
              <tr>
                {COLS.map((c, i) => (
                  <th key={i} className={i === 2 || i === 3 ? 'num' : undefined}>
                    {c || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((l) => {
                const busy = busyId === l.id;
                return (
                  <tr key={l.id} className={l.isActive ? undefined : 'inv-empty-row'}>
                    <td>
                      <b>{l.name}</b>
                      {l.code && <span className="inv-tag">{l.code}</span>}
                      <div className="muted inv-wrap">{addressLine(l.address) || 'No address'}</div>
                    </td>
                    <td>
                      <span className="inv-badges">
                        {l.isDefault && <span className="badge draft">Default</span>}
                        <span className={`badge ${l.isActive ? 'active' : 'archived'}`}>
                          {l.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </span>
                    </td>
                    <td className="num tabular">{qty(l.skuCount)}</td>
                    <td className="num tabular">{qty(l.unitsOnHand)}</td>
                    <td>
                      {canManage && (
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Edit ${l.name}`}
                            disabled={busy}
                            onClick={() => setEditing(l)}
                          >
                            Edit
                          </button>
                          {l.isActive && !l.isDefault && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={`Make ${l.name} the default location`}
                              disabled={busy}
                              onClick={() => change(l, { isDefault: true }, `${l.name} is now the default location.`)}
                            >
                              Make default
                            </button>
                          )}
                          {l.isActive ? (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              aria-label={`Deactivate ${l.name}`}
                              disabled={busy}
                              onClick={() => deactivate(l)}
                            >
                              {busy ? '…' : 'Deactivate'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={`Reactivate ${l.name}`}
                              disabled={busy}
                              onClick={() => change(l, { isActive: true }, `${l.name} reactivated.`)}
                            >
                              {busy ? '…' : 'Reactivate'}
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && (
        <LocationDialog
          location={editing === 'new' ? null : editing}
          isFirst={items.length === 0}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setErr('');
            setOk(message);
          }}
        />
      )}
    </>
  );
}

function LocationDialog({
  location,
  isFirst,
  onClose,
  onDone,
}: {
  location: Location | null;
  isFirst: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const create = useCreateLocation();
  const update = useUpdateLocation();
  const [name, setName] = useState(location?.name ?? '');
  const [code, setCode] = useState(location?.code ?? '');
  const [address, setAddress] = useState<Record<string, string>>(() => ({ ...(location?.address ?? {}) }));
  const [isDefault, setIsDefault] = useState(location?.isDefault ?? isFirst);
  const [err, setErr] = useState('');

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    const form = e.currentTarget;
    const n = name.trim();
    const c = code.trim();
    // The form is `noValidate`: the shared rules are flagged on their fields, then checkValidity
    // reports every broken control and lib/inline-validation shows its message under the field.
    flag(form, 'name', checkText(name, { required: true, max: NAME_MAX }));
    flag(form, 'code', checkLocationCode(c));
    flag(form, 'pincode', checkPincode(address.pincode ?? '', { required: false }));
    flag(form, 'phone', checkPhoneAny(address.phone ?? '', { required: false }));
    if (!form.checkValidity()) {
      form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
      return;
    }
    const cleaned: Record<string, string> = {};
    // Keep keys this form does not edit, so saving never drops address data set elsewhere.
    for (const [k, v] of Object.entries(address)) if (v && v.trim()) cleaned[k] = v.trim();
    const addr = Object.keys(cleaned).length ? cleaned : null;

    const opts = {
      onSuccess: () => onDone(location ? `${n} saved.` : `${n} added.`),
      onError: (e2: unknown) => setErr(inventoryErrorMessage(e2)),
    };
    if (location) {
      const input: LocationInput = { name: n, code: c || null, address: addr };
      if (isDefault && !location.isDefault) input.isDefault = true;
      update.mutate({ id: location.id, input }, opts);
    } else {
      create.mutate({ name: n, code: c || undefined, address: addr ?? undefined, isDefault }, opts);
    }
  }

  const busy = create.isPending || update.isPending;

  return (
    <Dialog title={location ? `Edit ${location.name}` : 'New location'} onClose={onClose} busy={busy} wide>
      <form onSubmit={submit} noValidate>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="row">
          <div className="field">
            <label htmlFor={`${id}-name`}>Name</label>
            <input
              id={`${id}-name`}
              name="name"
              className="input"
              {...requiredText}
              maxLength={NAME_MAX}
              value={name}
              onChange={(e) => {
                unflag(e);
                setName(e.target.value);
              }}
              autoFocus
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-code`}>Code (optional)</label>
            <input
              id={`${id}-code`}
              name="code"
              className="input"
              {...fieldAttrs.machineKey}
              maxLength={LOCATION_CODE_MAX}
              data-message={LOCATION_CODE_MESSAGE}
              value={code}
              placeholder="e.g. WH1"
              onChange={(e) => {
                unflag(e);
                setCode(e.target.value.toUpperCase());
              }}
              aria-describedby={`${id}-code-hint`}
            />
            <span id={`${id}-code-hint`} className="muted inv-hint">
              Short and unique. Appears in exports.
            </span>
          </div>
        </div>
        <div className="inv-addr">
          {ADDRESS_FIELDS.map((f) => (
            <div className={`field${f.wide ? ' inv-addr-wide' : ''}`} key={f.key}>
              <label htmlFor={`${id}-${f.key}`}>{f.label}</label>
              <input
                id={`${id}-${f.key}`}
                name={f.key}
                className="input"
                {...f.attrs}
                value={address[f.key] ?? ''}
                onChange={(e) => {
                  unflag(e);
                  setAddress((a) => ({ ...a, [f.key]: e.target.value }));
                }}
              />
            </div>
          ))}
        </div>
        <div className="field">
          <label className="dt-check inv-check">
            <input
              type="checkbox"
              checked={isDefault}
              disabled={location?.isDefault || (location !== null && !location.isActive)}
              onChange={(e) => setIsDefault(e.target.checked)}
              aria-describedby={`${id}-def-hint`}
            />
            Default location
          </label>
          <span id={`${id}-def-hint`} className="muted inv-hint">
            {location?.isDefault
              ? 'To change this, make another location the default.'
              : 'Receipts and imports start with this location selected.'}
          </span>
        </div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : location ? 'Save location' : 'Add location'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
