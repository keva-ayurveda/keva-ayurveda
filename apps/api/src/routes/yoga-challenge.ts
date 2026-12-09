import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { istDate } from '../lib/appointments';
import {
  CHALLENGE_DAYS,
  challengeDayNumber,
  checkinInput,
  isOpenRunConflict,
  quizAnswers,
  recommendLevel,
  startChallengeInput,
} from '../lib/yoga';
import { challengeView } from '../lib/yoga-challenge';
import { yogaCustomerLimit } from './yoga-enrol';
import { z } from 'zod';

/**
 * The free 21-day challenge (Keva-owned; see YOGA.md). Registered from inside yogaRoutes, so the
 * `yoga_courses` flag and database checks already apply. No payment, no price.
 *
 * Without sign-in (10 a minute per IP):
 *   POST /v1/yoga/challenge/recommend   { quizAnswers } -> { level }   (nothing stored)
 * Customer (registered under the requireAuth child):
 *   GET  /v1/yoga/me/challenge
 *   POST /v1/yoga/me/challenge          { level }  ends any open run, starts a new one (quiz answers are not stored)
 *   POST /v1/yoga/me/challenge/checkin  { mood, energy, waterGlasses, sleepHours, dietNote? }
 *
 * Quiz answers and check-ins are health data. They are never logged (Fastify's request line has
 * only method, path and route; bodies are not logged), never put in a URL, analytics or email.
 * Every query is filtered by the token-derived customer id; no run id comes from the client.
 */

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId?: string }).userId!;

const recommendInput = z
  .object({
    quizAnswers,
  })
  .strict();

type Executor = Pick<NonNullable<typeof db>, 'select'>;

/** One lock per customer for the length of a transaction; serialises start and check-in. */
const lockCustomer = (tx: Pick<NonNullable<typeof db>, 'execute'>, customerId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'yoga_challenge:' + customerId}))`);

async function currentView(customerId: string, now: Date, ex: Executor = db!) {
  const [run] = await ex
    .select({
      id: schema.yogaChallengeRuns.id,
      level: schema.yogaChallengeRuns.level,
      startedOn: schema.yogaChallengeRuns.startedOn,
    })
    .from(schema.yogaChallengeRuns)
    .where(and(eq(schema.yogaChallengeRuns.customerId, customerId), isNull(schema.yogaChallengeRuns.endedAt)))
    .orderBy(desc(schema.yogaChallengeRuns.createdAt), desc(schema.yogaChallengeRuns.id))
    .limit(1);
  if (!run) return { run: null, view: challengeView(null, [], now) };
  const checkins = await ex
    .select({ dayNumber: schema.yogaChallengeCheckins.dayNumber })
    .from(schema.yogaChallengeCheckins)
    .where(eq(schema.yogaChallengeCheckins.runId, run.id));
  return { run, checkins, view: challengeView(run, checkins, now) };
}

export async function yogaChallengePublicRoutes(app: FastifyInstance) {
  app.post(
    '/v1/yoga/challenge/recommend',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const body = recommendInput.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      return { level: recommendLevel(body.data.quizAnswers) };
    },
  );
}

export async function yogaChallengeMeRoutes(app: FastifyInstance) {
  app.get('/v1/yoga/me/challenge', async (req) => {
    return (await currentView(userIdOf(req), new Date())).view;
  });

  app.post(
    '/v1/yoga/me/challenge',
    { config: { rateLimit: yogaCustomerLimit('yoga-challenge', 30) } },
    async (req, reply) => {
      const body = startChallengeInput.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const customerId = userIdOf(req);
      const now = new Date();
      try {
        await db!.transaction(async (tx) => {
          await lockCustomer(tx, customerId);
          await tx
            .update(schema.yogaChallengeRuns)
            .set({ endedAt: now })
            .where(and(eq(schema.yogaChallengeRuns.customerId, customerId), isNull(schema.yogaChallengeRuns.endedAt)));
          await tx.insert(schema.yogaChallengeRuns).values({
            customerId,
            level: body.data.level,
            startedOn: istDate(now),
          });
        });
      } catch (err) {
        // The one-open-run index (backstop to the lock): a simultaneous start already opened a run, so answer
        // with that run, exactly as a successful start does.
        if (!isOpenRunConflict(err)) throw err;
      }
      return (await currentView(customerId, now)).view;
    },
  );

  app.post(
    '/v1/yoga/me/challenge/checkin',
    { config: { rateLimit: yogaCustomerLimit('yoga-checkin', 30) } },
    async (req, reply) => {
      const body = checkinInput.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      const customerId = userIdOf(req);
      const now = new Date();
      const result = await db!.transaction(async (tx) => {
        await lockCustomer(tx, customerId);
        const cur = await currentView(customerId, now, tx);
        if (!cur.run) return { error: 'no_challenge' as const };
        const day = challengeDayNumber(cur.run.startedOn, now);
        if (day > CHALLENGE_DAYS) return { error: 'finished' as const };
        const values = {
          mood: body.data.mood,
          energy: body.data.energy,
          waterGlasses: body.data.waterGlasses,
          sleepHours: String(body.data.sleepHours),
          dietNote: body.data.dietNote || null,
          completedAt: now,
        };
        await tx
          .insert(schema.yogaChallengeCheckins)
          .values({ runId: cur.run.id, dayNumber: day, ...values })
          .onConflictDoUpdate({
            target: [schema.yogaChallengeCheckins.runId, schema.yogaChallengeCheckins.dayNumber],
            set: values,
          });
        return { view: (await currentView(customerId, now, tx)).view };
      });
      if ('error' in result) return reply.code(result.error === 'finished' ? 409 : 404).send({ error: result.error });
      return result.view;
    },
  );
}
