import type { ReactNode } from 'react';
import Dialog from '../../components/inventory/Dialog';
// The shared Dialog takes its panel styles (.inv-dialog*) from the inventory stylesheet.
import '../inventory.css';
import './yoga.css';

export { Dialog };

/** "Are you sure?" on the admin's own dialog (focus trapped, Esc and backdrop close). Enter confirms. */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busy = false,
  danger = true,
  error = '',
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  danger?: boolean;
  error?: string;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title={title} onClose={onClose} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
      >
        {error && (
          <div className="err" role="alert">
            {error}
          </div>
        )}
        <div>{children}</div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || confirmDisabled}>
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
