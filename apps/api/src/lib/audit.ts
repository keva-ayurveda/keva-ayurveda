import { createHash } from 'node:crypto';
import type { FastifyRequest } from 'fastify';
import { db, schema } from '@store/db';
import type { DbTx } from './inventory';
import type { StaffContext } from './auth';

/**
 * Staff audit trail — who did what to which record, from where, and whether it was allowed.
 *
 * Rows go to the existing `audit_log` table. Its fixed columns are staff_id, action, entity and
 * entity_id (a uuid); everything else (actor email/role, outcome, before/after, reason, request
 * id, hashed IP) is kept in the `data` jsonb so the trail needs no migration to grow.
 *
 * Placement rule for callers: when the action runs in a transaction, write the audit row inside
 * it, so an action that cannot be recorded does not happen. Otherwise write straight after the
 * action succeeds, through `auditAfter`, which never fails the request — the change has already
 * been made, and refusing to answer would only make the client retry it.
 */

export type AuditOutcome = 'success' | 'denied' | 'failure';

export interface AuditEntry {
  actorId: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  /** Dotted verb, e.g. 'order.cancel', 'staff.role_change'. */
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  outcome: AuditOutcome;
  /** What changed: the accepted patch, or { before, after } where the old value matters. */
  changes?: unknown;
  reason?: string | null;
  requestId?: string | null;
  ipHash?: string | null;
}

type AuditExecutor = Pick<typeof db, 'insert'> | Pick<DbTx, 'insert'>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * SHA-256 of the client IP. Enough to tell "same place as yesterday" apart from "somewhere new"
 * without keeping the address itself. It is pseudonymous, not anonymous: the IPv4 space is small
 * enough to brute-force, so treat the column as personal data.
 */
export function hashIp(ip: string | undefined | null): string | null {
  if (!ip) return null;
  return createHash('sha256').update(ip).digest('hex');
}

/** The actor and request fields every audit row from an admin route carries. */
export function auditActor(
  req: FastifyRequest,
): Pick<AuditEntry, 'actorId' | 'actorEmail' | 'actorRole' | 'requestId' | 'ipHash'> {
  const staff = (req as FastifyRequest & { staff?: StaffContext }).staff;
  return {
    actorId: staff?.userId ?? null,
    actorEmail: staff?.email ?? null,
    actorRole: staff?.role ?? null,
    requestId: req.id,
    ipHash: hashIp(req.ip),
  };
}

/** Insert one audit row. Throws on failure, so a transaction it runs in rolls back. */
export async function writeAudit(executor: AuditExecutor, entry: AuditEntry): Promise<void> {
  // entity_id is a uuid column; a non-uuid key (a settings key, an email) is kept in data instead
  // of failing the insert.
  const entityIsUuid = !!entry.entityId && UUID_RE.test(entry.entityId);
  await (executor as Pick<typeof db, 'insert'>).insert(schema.auditLog).values({
    staffId: entry.actorId && UUID_RE.test(entry.actorId) ? entry.actorId : null,
    action: entry.action,
    entity: entry.entityType ?? null,
    entityId: entityIsUuid ? entry.entityId! : null,
    data: {
      source: 'admin',
      outcome: entry.outcome,
      actorEmail: entry.actorEmail ?? null,
      actorRole: entry.actorRole ?? null,
      ...(entry.entityId && !entityIsUuid ? { entityKey: entry.entityId } : {}),
      changes: entry.changes ?? null,
      reason: entry.reason ?? null,
      requestId: entry.requestId ?? null,
      ipHash: entry.ipHash ?? null,
    },
  });
}

/**
 * Audit an admin action that has already happened, outside any transaction. A failed write is
 * logged loudly but does not turn a completed action into an error response.
 */
export async function auditAfter(
  req: FastifyRequest,
  entry: Omit<AuditEntry, 'actorId' | 'actorEmail' | 'actorRole' | 'requestId' | 'ipHash' | 'outcome'> & {
    outcome?: AuditOutcome;
  },
): Promise<void> {
  if (!db) return;
  try {
    await writeAudit(db, { ...auditActor(req), outcome: 'success', ...entry });
  } catch (err) {
    req.log.error({ err, action: entry.action }, 'audit write failed');
  }
}

/** Audit inside a transaction the action is part of — failure rolls the action back. */
export function auditInTx(
  tx: DbTx,
  req: FastifyRequest,
  entry: Omit<AuditEntry, 'actorId' | 'actorEmail' | 'actorRole' | 'requestId' | 'ipHash' | 'outcome'> & {
    outcome?: AuditOutcome;
  },
): Promise<void> {
  return writeAudit(tx, { ...auditActor(req), outcome: 'success', ...entry });
}
