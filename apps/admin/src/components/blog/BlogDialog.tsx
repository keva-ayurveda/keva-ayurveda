import type { ReactNode } from 'react';
import Dialog from '../inventory/Dialog';
// The shared Dialog takes its panel styles (.inv-dialog*) from the inventory stylesheet.
import '../../pages/inventory.css';
import './blog.css';

export { Dialog };

/**
 * "Are you sure?" on the admin's own dialog (focus trapped, Esc and backdrop close, focus returns
 * to the opener). The confirm button is the form's submit, so Enter confirms.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  busyLabel = 'Working…',
  danger = true,
  busy = false,
  error = '',
  confirmDisabled = false,
  onConfirm,
  onClose,
}: {
  title: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  busyLabel?: string;
  danger?: boolean;
  busy?: boolean;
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
        <div className="blog-dialog-text">{children}</div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy || confirmDisabled}>
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
