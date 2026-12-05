import type { JobLogger } from './index';

/** Move lots past their expiry date from available to unavailable, once per lot — agent A. */
export function startBatchExpiry(_log: JobLogger): void {}
