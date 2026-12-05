import { Link } from 'react-router-dom';
import { inventoryErrorMessage, useBatchOrders } from '../../lib/inventory-api';
import Dialog from './Dialog';
import { fmtDate, fmtDateTime, qty } from './format';
import { TableSkeleton } from '../Skeleton';

/** "Orders that received this lot" (GET /v1/admin/inventory/batches/:id/orders) for a recall. */
export default function RecallDialog({
  batchId,
  label,
  onClose,
}: {
  batchId: string;
  /** Shown in the title until the batch itself has loaded. */
  label: string;
  onClose: () => void;
}) {
  const { data, error, isLoading } = useBatchOrders(batchId);
  const batch = data?.batch;
  const units = data?.items.reduce((n, o) => n + o.quantity, 0) ?? 0;

  return (
    <Dialog title={`Orders that received batch ${batch?.batchNumber ?? label}`} onClose={onClose} wide>
      {batch && (
        <p className="muted inv-dialog-help">
          {batch.locationName} · expires {fmtDate(batch.expiryDate)} · {qty(batch.quantity)} unit
          {batch.quantity === 1 ? '' : 's'} still in stock
          {data && data.items.length > 0 && (
            <>
              {' '}
              · {qty(units)} unit{units === 1 ? '' : 's'} sent in {qty(data.items.length)} order
              {data.items.length === 1 ? '' : 's'}
            </>
          )}
        </p>
      )}
      {error ? (
        <div className="err" role="alert">
          {inventoryErrorMessage(error)}
        </div>
      ) : (
        <div className="inv-scroll">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Placed</th>
                <th>Customer</th>
                <th className="num">Units</th>
                <th>Status</th>
              </tr>
            </thead>
            {isLoading ? (
              <TableSkeleton cols={5} rows={4} />
            ) : (
              <tbody>
                {data?.items.length === 0 && (
                  <tr>
                    <td colSpan={5} className="muted">
                      No order has received units from this batch.
                    </td>
                  </tr>
                )}
                {data?.items.map((o) => (
                  <tr key={`${o.orderId}`}>
                    <td>
                      <Link to={`/orders/${o.orderId}`} className="inv-title">
                        {o.orderNumber}
                      </Link>
                    </td>
                    <td>{fmtDateTime(o.placedAt)}</td>
                    <td>{o.customerName ?? <span className="muted">Guest</span>}</td>
                    <td className="num tabular">{qty(o.quantity)}</td>
                    <td>
                      <span className="badge archived">{o.status.replace(/_/g, ' ')}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
      )}
      <div className="inv-dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
