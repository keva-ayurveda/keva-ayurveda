import type { JobLogger } from './index';

/** Release stock reserved by checkouts left unpaid past settings.inventory.reservationMinutes (BR-03) — agent A. */
export function startReservationExpiry(_log: JobLogger): void {}
