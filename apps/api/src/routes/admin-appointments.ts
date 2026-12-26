import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { perm } from '../lib/admin-route';
import { auditInTx } from '../lib/audit';
import {
  APPOINTMENT_KINDS,
  APPOINTMENT_SEARCH_MAX,
  APPOINTMENT_SOURCES,
  APPOINTMENT_STATUSES,
  isBeforeBookedDay,
  isPastConfirmation,
  outboxIdsOf,
  parseAppointmentSearch,
  parseLocationFilter,
  withOutboxOutcomes,
  type AppointmentStatus,
} from '../lib/appointments';
import { notifyAppointmentConfirmed, type ConfirmNotifyResult } from '../lib/appointment-notify';
import { captureAppointmentStatusChanged } from '../lib/posthog';
import { consentsByCode, type ConsentView } from '../lib/consent';

/**
 * Admin → Appointments: bookings, enquiries and call-back requests from the WhatsApp menu and the
 * website form. Registered inside adminRoutes. API-only data (no RLS policy): `topic` and
 * `answers` can describe a health concern.
 *
 * GET   /v1/admin/appointments?status=&kind=&source=&location=&from=&to=&q=   appointment.read
 *       Newest first. status, kind and source take comma-separated lists. location takes comma-separated
 *       place names, any of which may appear in the stored location. from/to (YYYY-MM-DD, India) filter the
 *       day the list shows: the confirmed day (in India time) when there is one, else the preferred date.
 *       q is one search box: digits search the phone, anything else name, email, location and topic.
 * PATCH /v1/admin/appointments/:id                        appointment.manage — audited
 *       { status?, confirmedFor?, location?, note?, assignedTo? }. Confirming (or moving a
 *       confirmed time) tells the customer on WhatsApp after the change is saved; the response
 *       says whether it went: { appointment, notified, channel?, reason? }.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const listQuery = z.object({
  status: z.string().max(200).optional(),
  kind: z.string().max(200).optional(),
  source: z.string().max(200).optional(),
  from: z.string().regex(ISO_DATE).optional(),
  to: z.string().regex(ISO_DATE).optional(),
  // appointments (Keva-owned module, see APPOINTMENTS.md)
  location: z.string().max(400).optional(),
  q: z.string().trim().max(APPOINTMENT_SEARCH_MAX).optional(),
});

/** "a,b" → the values that are in `allowed`; unknown ones are dropped, not an error. */
function listOf<T extends string>(raw: string | undefined, allowed: readonly T[]): T[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is T => (allowed as readonly string[]).includes(s));
}

export { listQuery as appointmentListQuery };

export const appointmentPatchSchema = z
  .object({
    status: z.enum(APPOINTMENT_STATUSES).optional(),
    confirmedFor: z.string().datetime({ offset: true }).nullable().optional(),
    location: z.string().trim().max(120).nullable().optional(),
    note: z.string().trim().max(2000).nullable().optional(),
    assignedTo: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, 'nothing to change');

type AppointmentRow = typeof schema.appointments.$inferSelect;

/**
 * Rows with each WhatsApp session message showing its outbox row's current status (sent,
 * delivered, failed), which the delivery receipts keep up to date. A failed lookup leaves the
 * logged outcome: the list must still load.
 */
async function withLiveOutcomes<R extends { answers: unknown }>(rows: R[]): Promise<R[]> {
  const ids = outboxIdsOf(rows);
  if (!db || !ids.length) return rows;
  const t = schema.waOutbox;
  try {
    const found = await db.select({ id: t.id, status: t.status }).from(t).where(inArray(t.id, ids));
    const statuses = new Map(found.map((r) => [r.id, r.status]));
    return rows.map((r) => {
      const answers = withOutboxOutcomes(r.answers, statuses);
      return answers === r.answers ? r : { ...r, answers };
    });
  } catch {
    return rows;
  }
}

/**
 * Each row with the consent its code points at (consent, Keva-owned, see CONSENT.md). Older rows have no code;
 * a consent that cannot be read leaves `consent` null rather than failing the list.
 */
async function withConsents<R extends { consentCode: string | null }>(rows: R[]): Promise<(R & { consent: ConsentView | null })[]> {
  let found = new Map<string, ConsentView>();
  try {
    found = await consentsByCode(rows.map((r) => r.consentCode));
  } catch {
    // the list still loads
  }
  return rows.map((r) => ({ ...r, consent: (r.consentCode && found.get(r.consentCode)) || null }));
}

/** The fields an audit row records (never `answers`, which can hold health details). */
function auditable(row: Pick<AppointmentRow, 'status' | 'confirmedFor' | 'location' | 'note' | 'assignedTo'>) {
  return {
    status: row.status,
    confirmedFor: row.confirmedFor?.toISOString() ?? null,
    location: row.location,
    note: row.note,
    assignedTo: row.assignedTo,
  };
}

export async function appointmentAdminRoutes(app: FastifyInstance) {
  app.get<{ Querystring: Record<string, string | undefined> }>(
    '/v1/admin/appointments',
    perm('appointment.read'),
    async (req, reply) => {
      if (!db) return [];
      const q = listQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid' });
      const a = schema.appointments;
      const statuses = listOf(q.data.status, APPOINTMENT_STATUSES);
      const kinds = listOf(q.data.kind, APPOINTMENT_KINDS);
      const sources = listOf(q.data.source, APPOINTMENT_SOURCES);
      const search = parseAppointmentSearch(q.data.q);
      const places = parseLocationFilter(q.data.location);
      // The day the admin list shows: confirmed day in India time, else the day the customer asked for.
      const day = sql`coalesce((${a.confirmedFor} at time zone 'Asia/Kolkata')::date, ${a.preferredDate})`;
      const filters = [
        search?.kind === 'phone' ? ilike(a.phone, search.pattern) : undefined,
        search?.kind === 'text'
          ? or(
              ilike(a.name, search.pattern),
              ilike(a.email, search.pattern),
              ilike(a.location, search.pattern),
              ilike(a.topic, search.pattern),
            )
          : undefined,
        statuses.length ? inArray(a.status, statuses) : undefined,
        kinds.length ? inArray(a.kind, kinds) : undefined,
        sources.length ? inArray(a.source, sources) : undefined,
        places.length ? or(...places.map((p) => ilike(a.location, p))) : undefined,
        q.data.from ? sql`${day} >= ${q.data.from}::date` : undefined,
        q.data.to ? sql`${day} <= ${q.data.to}::date` : undefined,
      ].filter((f) => f !== undefined);
      const rows = await db
        .select()
        .from(a)
        .where(filters.length ? and(...filters) : undefined)
        // Newest request first (Keva: staff work the inbox top-down), so the 200 cap drops the oldest.
        .orderBy(desc(a.createdAt), asc(a.id))
        .limit(200);
      return withConsents(await withLiveOutcomes(rows));
    },
  );

  app.patch<{ Params: { id: string } }>(
    '/v1/admin/appointments/:id',
    perm('appointment.manage'),
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      // A malformed id is simply not found (rather than a uuid cast error from Postgres).
      if (!z.string().uuid().safeParse(req.params.id).success) return reply.code(404).send({ error: 'not found' });
      const body = appointmentPatchSchema.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid', details: body.error.flatten() });
      const patch = body.data;
      // Confirm or move an appointment to a time from now on, never into the past (appointments, Keva-owned module, see APPOINTMENTS.md).
      if (patch.confirmedFor && isPastConfirmation(new Date(patch.confirmedFor), new Date())) {
        return reply.code(400).send({ error: 'confirmed_for_past' });
      }
      const a = schema.appointments;

      if (patch.assignedTo) {
        const [member] = await db
          .select({ userId: schema.staffMembers.userId })
          .from(schema.staffMembers)
          .where(eq(schema.staffMembers.userId, patch.assignedTo))
          .limit(1);
        if (!member) return reply.code(400).send({ error: 'unknown_staff' });
      }

      const outcome = await db.transaction(async (tx) => {
        const [before] = await tx.select().from(a).where(eq(a.id, req.params.id)).for('update');
        if (!before) return { error: 'not_found' as const };

        // Nor to a day before the one the customer booked (appointments, Keva-owned module, see APPOINTMENTS.md).
        if (patch.confirmedFor && isBeforeBookedDay(new Date(patch.confirmedFor), before.preferredDate)) {
          return { error: 'confirmed_for_before_booked' as const };
        }

        const status = (patch.status ?? before.status) as AppointmentStatus;
        const confirmedFor =
          patch.confirmedFor === undefined ? before.confirmedFor : patch.confirmedFor ? new Date(patch.confirmedFor) : null;
        if (status === 'confirmed' && !confirmedFor) return { error: 'confirmed_for_required' as const };

        const [after] = await tx
          .update(a)
          .set({
            status,
            confirmedFor,
            ...(patch.location !== undefined ? { location: patch.location || null } : {}),
            ...(patch.note !== undefined ? { note: patch.note || null } : {}),
            ...(patch.assignedTo !== undefined ? { assignedTo: patch.assignedTo } : {}),
            updatedAt: new Date(),
          })
          .where(eq(a.id, before.id))
          .returning();
        await auditInTx(tx, req, {
          action: 'appointment.update',
          entityType: 'appointment',
          entityId: before.id,
          changes: { before: auditable(before), after: auditable(after!) },
        });
        return { before, after: after! };
      });

      if ('error' in outcome) {
        return outcome.error === 'not_found'
          ? reply.code(404).send({ error: 'not found' })
          : reply.code(400).send({ error: outcome.error });
      }

      // After commit: tell the customer when the appointment became confirmed or its time moved.
      const { before, after } = outcome;
      // Confirmed, completed, no-show or cancelled: the clinic's half of the appointment funnel.
      if (before.status !== after.status) {
        captureAppointmentStatusChanged(
          {
            id: after.id,
            kind: after.kind,
            source: after.source,
            location: after.location,
            preferredDate: after.preferredDate,
            createdAt: after.createdAt,
          },
          { from: before.status, to: after.status },
          req.log,
        );
      }
      const timeChanged = before.confirmedFor?.getTime() !== after.confirmedFor?.getTime();
      const shouldNotify =
        after.status === 'confirmed' && !!after.confirmedFor && (before.status !== 'confirmed' || timeChanged);
      if (!shouldNotify) return { appointment: after };

      const result: ConfirmNotifyResult = await notifyAppointmentConfirmed(after, req.log);
      // Re-read so the response carries the `_notifications` entry just logged.
      const [fresh] = await db.select().from(a).where(eq(a.id, after.id)).limit(1).catch(() => [after]);
      const [appointment] = await withConsents(await withLiveOutcomes([fresh ?? after]));
      return { appointment, ...result };
    },
  );
}
