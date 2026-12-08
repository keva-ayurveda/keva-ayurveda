import type { FastifyInstance, FastifyRequest } from 'fastify';
import { and, desc, eq, isNull } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { istDate } from '../lib/appointments';
import { CHALLENGE_DAYS, challengeDayNumber, checkinInput, recommendLevel, startChallengeInput } from '../lib/yoga';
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
 *   POST /v1/yoga/me/challenge          { level, quizAnswers? }  ends any open run, starts a new one
 *   POST /v1/yoga/me/challenge/checkin  { mood, energy, waterGlasses, sleepHours, dietNote? }
 *
 * Quiz answers and check-ins are health data. They are never logged (Fastify's request line has
 * only method, path and route; bodies are not logged), never put in a URL, analytics or email.
 * Every query is filtered by the token-derived customer id; no run id comes from the client.
 */

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId?: string }).userId!;

const recommendInput = z
  .object({
    quizAnswers: z
      .record(z.string(), z.number().int().min(0).max(20))
      .refine((r) => Object.keys(r).length <= 10, { message: 'at most 10 answers' }),
  })
  .strict();

async function currentView(customerId: string, now: Date) {
  const [run] = await db!
    .select({
      id: schema.yogaChallengeRuns.id,
      level: schema.yogaChallengeRuns.level,
      startedOn: schema.yogaChallengeRuns.startedOn,
    })
    .from(schema.yogaChallengeRuns)
    .where(and(eq(schema.yogaChallengeRuns.customerId, customerId), isNull(schema.yogaChallengeRuns.endedAt)))
    .orderBy(desc(schema.yogaChallengeRuns.createdAt))
    .limit(1);
  if (!run) return { run: null, view: challengeView(null, [], now) };
  const checkins = await db!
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
      await db!.transaction(async (tx) => {
        await tx
          .update(schema.yogaChallengeRuns)
          .set({ endedAt: now })
          .where(and(eq(schema.yogaChallengeRuns.customerId, customerId), isNull(schema.yogaChallengeRuns.endedAt)));
        await tx.insert(schema.yogaChallengeRuns).values({
          customerId,
          level: body.data.level,
          quizAnswers: body.data.quizAnswers ?? {},
          startedOn: istDate(now),
        });
      });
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
      const cur = await currentView(customerId, now);
      if (!cur.run) return reply.code(404).send({ error: 'no_challenge' });
      const day = challengeDayNumber(cur.run.startedOn, now);
      if (day > CHALLENGE_DAYS) return reply.code(409).send({ error: 'finished' });
      const values = {
        mood: body.data.mood,
        energy: body.data.energy,
        waterGlasses: body.data.waterGlasses,
        sleepHours: String(body.data.sleepHours),
        dietNote: body.data.dietNote || null,
        completedAt: now,
      };
      await db!
        .insert(schema.yogaChallengeCheckins)
        .values({ runId: cur.run.id, dayNumber: day, ...values })
        .onConflictDoUpdate({
          target: [schema.yogaChallengeCheckins.runId, schema.yogaChallengeCheckins.dayNumber],
          set: values,
        });
      return (await currentView(customerId, now)).view;
    },
  );
}
