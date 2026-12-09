import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { RateLimitOptions } from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getUserId } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { fetchPayment, razorpay, razorpayConfigured, razorpayKeyId, verifyPaymentSignature } from '../lib/razorpay';
import { enrolInput, verifyInput } from '../lib/yoga';
import { confirmYogaPayment, reusableOrder } from '../lib/yoga-payments';
import { toCourseSummary } from '../lib/yoga-course';

/**
 * Paying for a yoga course (Keva-owned; see YOGA.md). Registered from inside the customer child of
 * yogaRoutes, so requireAuth and the `yoga_courses` flag already apply. `enrol` also needs the
 * `yoga_payments` flag; `verify` does not, so a payment already taken confirms with the flag off.
 *
 *   POST /v1/yoga/enrol         { priceOptionId } -> { paymentId, razorpayOrderId, amount, currency, keyId, courseTitle }
 *   POST /v1/yoga/enrol/verify  { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
 *
 * The amount and access days come from the price option row loaded here, never from the request.
 */

/** Per verified customer, falling back to IP (as checkoutKey in lib/rate-limit.ts). */
export const yogaCustomerLimit = (name: string, max: number): RateLimitOptions => ({
  max,
  timeWindow: '1 minute',
  keyGenerator: async (req: FastifyRequest) => {
    const userId = await getUserId(req).catch(() => null);
    return userId ? `${name}:${userId}` : `ip:${req.ip}`;
  },
});

const userIdOf = (req: FastifyRequest) => (req as FastifyRequest & { userId?: string }).userId!;

export async function yogaEnrolRoutes(app: FastifyInstance) {
  app.post(
    '/v1/yoga/enrol',
    { config: { rateLimit: yogaCustomerLimit('yoga-enrol', 10) } },
    async (req, reply) => {
      // Only starting a payment needs `yoga_payments`; verify stays open so money already taken confirms at once.
      if (!(await isFeatureEnabled('yoga_payments'))) return reply.code(404).send({ error: 'not_found' });
      const body = enrolInput.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      if (!razorpayConfigured) return reply.code(503).send({ error: 'prepaid_unavailable' });
      const customerId = userIdOf(req);

      const [option] = await db!
        .select({
          id: schema.yogaPriceOptions.id,
          amount: schema.yogaPriceOptions.amount,
          accessDays: schema.yogaPriceOptions.accessDays,
          isActive: schema.yogaPriceOptions.isActive,
          courseId: schema.yogaCourses.id,
          title: schema.yogaCourses.title,
          subtitle: schema.yogaCourses.subtitle,
          description: schema.yogaCourses.description,
          keywords: schema.yogaCourses.keywords,
          slug: schema.yogaCourses.slug,
          lengthDays: schema.yogaCourses.lengthDays,
          status: schema.yogaCourses.status,
        })
        .from(schema.yogaPriceOptions)
        .innerJoin(schema.yogaCourses, eq(schema.yogaCourses.id, schema.yogaPriceOptions.courseId))
        .where(eq(schema.yogaPriceOptions.id, body.data.priceOptionId))
        .limit(1);
      if (!option || option.status === 'hidden') return reply.code(404).send({ error: 'not_found' });
      if (!option.isActive) return reply.code(409).send({ error: 'not_enrollable' });

      const [lessons, options] = await Promise.all([
        db!
          .select({ status: schema.yogaLessons.status })
          .from(schema.yogaLessons)
          .where(eq(schema.yogaLessons.courseId, option.courseId)),
        db!
          .select({
            amount: schema.yogaPriceOptions.amount,
            accessDays: schema.yogaPriceOptions.accessDays,
            isActive: schema.yogaPriceOptions.isActive,
          })
          .from(schema.yogaPriceOptions)
          .where(eq(schema.yogaPriceOptions.courseId, option.courseId))
          .orderBy(asc(schema.yogaPriceOptions.position)),
      ]);
      if (!toCourseSummary(option, lessons, options).enrollable) {
        return reply.code(409).send({ error: 'not_enrollable' });
      }

      await db!
        .insert(schema.yogaEnrolments)
        .values({ customerId, courseId: option.courseId, status: 'pending' })
        .onConflictDoNothing();
      const [enrolment] = await db!
        .select({ id: schema.yogaEnrolments.id })
        .from(schema.yogaEnrolments)
        .where(and(eq(schema.yogaEnrolments.customerId, customerId), eq(schema.yogaEnrolments.courseId, option.courseId)))
        .limit(1);
      if (!enrolment) return reply.code(500).send({ error: 'enrol_failed' });

      // Within 15 minutes a second attempt pays the SAME Razorpay order (one captured payment per order), so those two
      // attempts cannot both be charged. After that, or for another option, a new order is made (see reusableOrder).
      const [last] = await db!
        .select({
          id: schema.yogaPayments.id,
          providerOrderId: schema.yogaPayments.providerOrderId,
          status: schema.yogaPayments.status,
          priceOptionId: schema.yogaPayments.priceOptionId,
          amount: schema.yogaPayments.amount,
          accessDays: schema.yogaPayments.accessDays,
          createdAt: schema.yogaPayments.createdAt,
        })
        .from(schema.yogaPayments)
        .where(and(eq(schema.yogaPayments.enrolmentId, enrolment.id), eq(schema.yogaPayments.priceOptionId, option.id)))
        .orderBy(desc(schema.yogaPayments.createdAt))
        .limit(1);
      if (last && reusableOrder(last, option, new Date())) {
        return reply.code(201).send({
          paymentId: last.id,
          razorpayOrderId: last.providerOrderId,
          amount: last.amount,
          currency: 'INR',
          keyId: razorpayKeyId,
          courseTitle: option.title,
        });
      }

      const paymentId = randomUUID();
      let providerOrderId: string;
      try {
        const created = await razorpay.createOrder({
          amount: option.amount,
          currency: 'INR',
          receipt: `YOGA-${paymentId.slice(0, 8)}`,
          notes: { yogaPaymentId: paymentId },
        });
        providerOrderId = created.providerOrderId;
        await db!.insert(schema.yogaPayments).values({
          id: paymentId,
          enrolmentId: enrolment.id,
          priceOptionId: option.id,
          providerOrderId,
          amount: option.amount,
          currency: 'INR',
          accessDays: option.accessDays,
        });
      } catch (err) {
        req.log.error(err);
        const message = err instanceof Error ? err.message : '';
        if (message.startsWith('razorpay')) return reply.code(502).send({ error: 'payment_gateway_error' });
        return reply.code(500).send({ error: 'enrol_failed' });
      }

      return reply.code(201).send({
        paymentId,
        razorpayOrderId: providerOrderId,
        amount: option.amount,
        currency: 'INR',
        keyId: razorpayKeyId,
        courseTitle: option.title,
      });
    },
  );

  app.post(
    '/v1/yoga/enrol/verify',
    { config: { rateLimit: yogaCustomerLimit('yoga-verify', 10) } },
    async (req, reply) => {
      const body = verifyInput.safeParse(req.body);
      if (!body.success) return reply.code(400).send({ error: 'invalid' });
      if (!razorpayConfigured) return reply.code(503).send({ error: 'prepaid_unavailable' });
      const { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = body.data;

      if (!verifyPaymentSignature(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
        return reply.code(400).send({ error: 'invalid_signature' });
      }

      // Another customer's payment answers exactly like one that does not exist.
      const [pay] = await db!
        .select({
          id: schema.yogaPayments.id,
          enrolmentId: schema.yogaPayments.enrolmentId,
          providerOrderId: schema.yogaPayments.providerOrderId,
          amount: schema.yogaPayments.amount,
          currency: schema.yogaPayments.currency,
        })
        .from(schema.yogaPayments)
        .innerJoin(schema.yogaEnrolments, eq(schema.yogaEnrolments.id, schema.yogaPayments.enrolmentId))
        .where(and(eq(schema.yogaPayments.id, paymentId), eq(schema.yogaEnrolments.customerId, userIdOf(req))))
        .limit(1);
      if (!pay) return reply.code(404).send({ error: 'not_found' });
      if (pay.providerOrderId !== razorpayOrderId) return reply.code(400).send({ error: 'order_mismatch' });

      let gateway;
      try {
        gateway = await fetchPayment(razorpayPaymentId);
      } catch (err) {
        req.log.error(err);
        return reply.code(502).send({ error: 'payment_gateway_error' });
      }
      if (gateway.order_id !== razorpayOrderId) return reply.code(400).send({ error: 'payment_order_mismatch' });
      // Logged for a human: the payment row id and the amounts only, nothing about the customer.
      if (gateway.amount !== pay.amount) {
        req.log.error({ yogaPaymentId: pay.id, expected: pay.amount, received: gateway.amount }, 'yoga verify amount_mismatch');
        return reply.code(400).send({ error: 'amount_mismatch' });
      }
      if ((gateway.currency ?? '').toUpperCase() !== pay.currency.toUpperCase()) {
        req.log.error(
          { yogaPaymentId: pay.id, expected: pay.currency, received: gateway.currency ?? null },
          'yoga verify currency_mismatch',
        );
        return reply.code(400).send({ error: 'currency_mismatch' });
      }
      // Authorised but not yet captured: the payment.captured webhook confirms it.
      if (gateway.status === 'authorized') return reply.code(202).send({ status: 'pending' });
      if (gateway.status !== 'captured') {
        return reply.code(400).send({ error: 'payment_not_captured', status: gateway.status });
      }

      const result = await confirmYogaPayment(razorpayOrderId, {
        providerPaymentId: razorpayPaymentId,
        amount: gateway.amount,
        currency: gateway.currency,
        log: { info: (m) => req.log.info(m), error: (e) => req.log.error(e) },
      });
      if (result === 'mismatch') return reply.code(400).send({ error: 'payment_mismatch' });
      if (result === 'missing') return reply.code(404).send({ error: 'not_found' });
      const [enrolment] = await db!
        .select({ endsAt: schema.yogaEnrolments.endsAt })
        .from(schema.yogaEnrolments)
        .where(eq(schema.yogaEnrolments.id, pay.enrolmentId))
        .limit(1);
      return { status: result, endsAt: enrolment?.endsAt ?? null };
    },
  );
}
