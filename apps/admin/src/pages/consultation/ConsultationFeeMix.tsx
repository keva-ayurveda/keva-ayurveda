/**
 * Consultation module: how the period's consultation bookings chose to pay, shown under the dashboard's
 * appointment outcomes. Reads the `consultation` block the module adds to `ReportSummary.appointments`
 * (apps/api/src/routes/admin-reports.ts hook); shows nothing while the block is missing or all zero.
 */
import type { ReportAppointments } from '../../lib/reports-api';

export interface ConsultationFeeCounts {
  /** Paid online, confirmed by the gateway. */
  paid: number;
  /** Booked without paying ("pay at clinic"). */
  payAtClinic: number;
  /** Chose to pay online and did not finish, or (a chat booking) chose neither way yet. */
  notCompleted: number;
  refunded: number;
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function ConsultationFeeMix({ appointments }: { appointments: ReportAppointments }) {
  const c = (appointments as ReportAppointments & { consultation?: ConsultationFeeCounts }).consultation;
  if (!c) return null;
  if (c.paid + c.payAtClinic + c.notCompleted + c.refunded === 0) return null;
  const rows: [string, number][] = [
    ['Paid online', c.paid],
    ['Pay at clinic', c.payAtClinic],
    ['Payment not completed', c.notCompleted],
    ['Refunded', c.refunded],
  ];
  return (
    <>
      <h3 className="dash-subtitle">Consultation fee</h3>
      <dl className="dash-figures is-flush">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{inr.format(value)}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
