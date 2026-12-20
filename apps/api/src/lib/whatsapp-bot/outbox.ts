/**
 * The bot's reply outbox (`wa_outbox`). Meta does not guarantee that messages arrive in the order
 * they were sent, so a step's replies are queued and sent one at a time per customer: the next
 * row goes once the previous one is delivered (status webhook), or once it has waited
 * OUTBOX_DELIVERY_WAIT_MS without a receipt (jobs/whatsapp-bot.ts). Never in parallel.
 */
import type { FastifyBaseLogger } from 'fastify';
import { and, asc, eq, gt, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { sendMessage, type MessageRecipient, type WhatsAppMessageBody } from '../whatsapp-messages';
import type { DbTx } from '../inventory';
import { maskId, safeError } from './inbound';

export type BotLog = Pick<FastifyBaseLogger, 'info' | 'warn' | 'error'>;

/** How long a sent reply may go without a delivery receipt before the next one is sent anyway. */
export const OUTBOX_DELIVERY_WAIT_MS = 8_000;

/**
 * The longest one send may take. It runs under the session row lock, so without a bound a hung
 * connection to Meta would block that customer's messages, the job and a pool connection for
 * minutes. Kept well under the inbound claim window (INBOUND_RETRY_AFTER_MS) so a run waiting on
 * this lock is never re-claimed by the retry job.
 */
export const OUTBOX_SEND_TIMEOUT_MS = 10_000;

/** Rows sent per call when some fail on the way; the job picks up anything left. */
const MAX_SENDS_PER_CALL = 10;

export interface OutboxRowState {
  seq: number;
  status: string;
  sentAt: Date | null;
}

/**
 * The row to send next for one customer, or null to wait. A row still awaiting delivery (sent
 * less than `waitMs` ago) blocks; an older one counts as delivered for ordering. Then the lowest
 * queued `seq` goes. Pure.
 */
export function pickNextOutboxRow<T extends OutboxRowState>(
  rows: readonly T[],
  now: Date,
  waitMs = OUTBOX_DELIVERY_WAIT_MS,
): T | null {
  const awaiting = rows.some(
    (r) => r.status === 'sent' && r.sentAt != null && now.getTime() - r.sentAt.getTime() < waitMs,
  );
  if (awaiting) return null;
  let next: T | null = null;
  for (const r of rows) if (r.status === 'queued' && (!next || r.seq < next.seq)) next = r;
  return next;
}

/** Who a session's replies go to. A phone-keyed session never sends its key as a BSUID `recipient`. */
export function recipientOf(session: { userId: string; userIdKind: string; phone: string | null }): MessageRecipient {
  return session.userIdKind === 'phone'
    ? { phone: session.phone ?? session.userId }
    : { phone: session.phone, userId: session.userId };
}

/** Queue a step's replies after this customer's last row; returns the new rows' ids in order. Call under the session row lock. */
export async function enqueueOutbox(tx: DbTx, userId: string, bodies: WhatsAppMessageBody[]): Promise<string[]> {
  if (!bodies.length) return [];
  const t = schema.waOutbox;
  const [top] = await tx
    .select({ max: sql<number>`coalesce(max(${t.seq}), 0)::int` })
    .from(t)
    .where(eq(t.userId, userId));
  const base = Number(top?.max ?? 0);
  const rows = await tx
    .insert(t)
    .values(bodies.map((body, i) => ({ userId, seq: base + i + 1, body, status: 'queued' })))
    .returning({ id: t.id, seq: t.seq });
  return rows.sort((a, b) => a.seq - b.seq).map((r) => r.id);
}

/**
 * Send this customer's next reply if nothing is awaiting delivery. Holds the session row lock
 * while deciding and sending, so the webhook, the processor and the job never send two rows at
 * once for one customer. A row that fails to send is marked failed and the next one is tried.
 * Returns how many rows were sent (0 or 1).
 */
export async function sendNextOutbox(userId: string, log: BotLog): Promise<number> {
  if (!db) return 0;
  const t = schema.waOutbox;
  const s = schema.waSessions;
  for (let i = 0; i < MAX_SENDS_PER_CALL; i++) {
    const outcome = await db.transaction(async (tx) => {
      const [session] = await tx
        .select({ userId: s.userId, userIdKind: s.userIdKind, phone: s.phone })
        .from(s)
        .where(eq(s.userId, userId))
        .for('update');
      if (!session) return 'idle' as const;

      const now = new Date();
      const rows = await tx
        .select({ id: t.id, seq: t.seq, status: t.status, sentAt: t.sentAt, body: t.body })
        .from(t)
        .where(
          and(
            eq(t.userId, userId),
            or(
              eq(t.status, 'queued'),
              and(eq(t.status, 'sent'), gt(t.sentAt, new Date(now.getTime() - OUTBOX_DELIVERY_WAIT_MS))),
            ),
          ),
        )
        .orderBy(asc(t.seq));
      const next = pickNextOutboxRow(rows, now);
      if (!next) return 'idle' as const;

      try {
        const { messageId } = await sendMessage(recipientOf(session), next.body as WhatsAppMessageBody, {
          signal: AbortSignal.timeout(OUTBOX_SEND_TIMEOUT_MS),
        });
        await tx.update(t).set({ status: 'sent', messageId, sentAt: new Date() }).where(eq(t.id, next.id));
        return 'sent' as const;
      } catch (err) {
        await tx.update(t).set({ status: 'failed' }).where(eq(t.id, next.id));
        log.warn({ user: maskId(userId), seq: next.seq, err: safeError(err) }, 'whatsapp bot reply not sent');
        return 'failed' as const;
      }
    });
    if (outcome === 'sent') return 1;
    if (outcome === 'idle') return 0;
  }
  return 0;
}

/**
 * Advance the outbox on a delivery receipt: `delivered`/`read` marks the row delivered and
 * `failed` marks it failed. Returns the customer whose next row may now go, or null when the
 * receipt is not for a bot reply (or changes nothing).
 */
export async function advanceOutboxOnStatus(messageId: string, status: string): Promise<string | null> {
  if (!db || !messageId) return null;
  const next = status === 'delivered' || status === 'read' ? 'delivered' : status === 'failed' ? 'failed' : null;
  if (!next) return null;
  const t = schema.waOutbox;
  const [row] = await db
    .update(t)
    .set({ status: next })
    .where(and(eq(t.messageId, messageId), eq(t.status, 'sent')))
    .returning({ userId: t.userId });
  return row?.userId ?? null;
}
