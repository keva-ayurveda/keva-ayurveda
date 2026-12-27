import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { RateLimitOptions } from '@fastify/rate-limit';
import { randomUUID } from 'node:crypto';
import { and, desc, eq, ne } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getUserId } from '../lib/auth';
import { isFeatureEnabled } from '../lib/feature-flags';
import { fetchPayment, razorpay, razorpayConfigured, razorpayKeyId, verifyPaymentSignature } from '../lib/razorpay';
import { aurevaConfigured } from '../lib/aureva';
import { enrolInput, verifyInput } from '../lib/yoga';
import { renewable } from '../lib/yoga-aureva-rules';
import { confirmYogaPayment, decidePriorOrder, needsGatewayCheck } from '../lib/yoga-payments';
import { fetchOrderPayments } from '../lib/yoga-razorpay';
import { toCourseSummary } from '../lib/yoga-course';
import { honourFormConsent, recordConsent, requestEvidence } from '../lib/consent'; // consent (Keva-owned, see CONSENT.md)

/**
 * Paying for a yoga course (Keva-owned; see YOGA.md). Registered from inside the customer child of
 * yogaRoutes, so requireAuth and the `yoga_courses` flag already apply. `enrol` also needs the
 * `yoga_payments` flag; `verify` does not, so a payment already taken confirms with the flag off.
 *
 *   POST /v1/yoga/enrol         { courseSlug, name, email, phone, months? } (a renewal needs only courseSlug and months) -> { paymentId, razorpayOrderId, amount, currency, keyId, courseTitle }
 *   POST /v1/yoga/enrol/verify  { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature } -> { status }
 *
 * The amount comes from the course row loaded here, never from the request. Patient details are stored on the
 * enrolment (they are what is sent to Aureva) and never logged.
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
      if (!aurevaConfigured) return reply.code(503).send({ error: 'yoga_delivery_unavailable' });
      const customerId = userIdOf(req);
      const { courseSlug, name, email, phone, months, whatsappUpdates } = body.data;

      const [course] = await db!
        .select({
          id: schema.yogaCourses.id,
          slug: schema.yogaCourses.slug,
          title: schema.yogaCourses.title,
          subtitle: schema.yogaCourses.subtitle,
          description: schema.yogaCourses.description,
          keywords: schema.yogaCourses.keywords,
          lengthDays: schema.yogaCourses.lengthDays,
          status: schema.yogaCourses.status,
          price: schema.yogaCourses.price,
          aurevaCourseId: schema.yogaCourses.aurevaCourseId,
        })
        .from(schema.yogaCourses)
        .where(and(eq(schema.yogaCourses.slug, courseSlug), ne(schema.yogaCourses.status, 'hidden')))
        .limit(1);
      if (!course) return reply.code(404).send({ error: 'not_found' });
      if (!toCourseSummary(course).enrollable || course.price === null) {
        return reply.code(409).send({ error: 'not_enrollable' });
      }
      // The course price is per month; the customer pays for the months chosen.
      const price = course.price * months;

      // An active enrolment is a renewal: allowed only once access has ended or ends within the renew window (the
      // remaining days are not carried over at Aureva). Its patient details are kept as first given.
      const now = new Date();
      const enrolmentKey = and(eq(schema.yogaEnrolments.customerId, customerId), eq(schema.yogaEnrolments.courseId, course.id));
      const [existing] = await db!
        .select({ id: schema.yogaEnrolments.id, status: schema.yogaEnrolments.status, endsAt: schema.yogaEnrolments.endsAt })
        .from(schema.yogaEnrolments)
        .where(enrolmentKey)
        .limit(1);
      const renewing = existing?.status === 'active';
      if (renewing && !renewable(existing.endsAt, now)) return reply.code(409).send({ error: 'already_enrolled' });
      if (!renewing && (!name || !email || !phone)) return reply.code(400).send({ error: 'invalid' });

      // Create or refresh the pending enrolment with the patient details. An active one is left alone (the update is
      // skipped, no row comes back), so a purchase that confirms between two calls is never knocked back to pending.
      let enrolment: { id: string } | undefined = renewing ? { id: existing.id } : undefined;
      if (!enrolment) {
        // The confirmations box as a consent record, saved first and never stopping the purchase (CONSENT.md). A
        // ticked box lifts an earlier WhatsApp STOP for this number, as on the other forms.
        let consentCode: string | null = null;
        if (whatsappUpdates !== undefined) {
          try {
            consentCode = await recordConsent({
              phone: phone!,
              source: 'yoga_enrol',
              updates: whatsappUpdates,
              userId: customerId,
              ...requestEvidence(req),
            });
            await honourFormConsent(phone!, whatsappUpdates);
          } catch (err) {
            req.log.warn({ err }, 'yoga enrol consent not recorded');
          }
        }
        const consent = { whatsappUpdates: whatsappUpdates ?? null, consentCode };
        [enrolment] = await db!
          .insert(schema.yogaEnrolments)
          .values({
            customerId,
            courseId: course.id,
            status: 'pending',
            patientName: name,
            patientEmail: email,
            patientPhone: phone,
            ...consent,
          })
          .onConflictDoUpdate({
            target: [schema.yogaEnrolments.customerId, schema.yogaEnrolments.courseId],
            set: { status: 'pending', patientName: name, patientEmail: email, patientPhone: phone, ...consent, updatedAt: now },
            setWhere: ne(schema.yogaEnrolments.status, 'active'),
          })
          .returning({ id: schema.yogaEnrolments.id });
      }
      // No row back: it became active between the read and the write (another tab paid).
      if (!enrolment) return reply.code(409).send({ error: 'already_enrolled' });

      // Within 15 minutes a second attempt pays the SAME Razorpay order (one captured payment per order). After that
      // the gateway is asked whether the earlier order was paid but never confirmed (tab closed before verify): then it
      // is confirmed, not charged again. See decidePriorOrder.
      const [prior] = await db!
        .select({
          id: schema.yogaPayments.id,
          providerOrderId: schema.yogaPayments.providerOrderId,
          status: schema.yogaPayments.status,
          amount: schema.yogaPayments.amount,
          currency: schema.yogaPayments.currency,
          createdAt: schema.yogaPayments.createdAt,
        })
        .from(schema.yogaPayments)
        .where(eq(schema.yogaPayments.enrolmentId, enrolment.id))
        .orderBy(desc(schema.yogaPayments.createdAt))
        .limit(1);

      let payments: { id: string; status: string; amount: number; currency: string }[] | null = null;
      if (needsGatewayCheck(prior ?? null)) {
        try {
          payments = await fetchOrderPayments(prior!.providerOrderId);
        } catch (err) {
          req.log.error(err);
          return reply.code(502).send({ error: 'payment_gateway_error' });
        }
      }
      // A captured row: the payment may have been confirmed since the upsert above, so read the enrolment again.
      let enrolmentStatus: string | null = null;
      let canRenew = false;
      if (prior?.status === 'captured') {
        const [current] = await db!
          .select({ status: schema.yogaEnrolments.status, endsAt: schema.yogaEnrolments.endsAt })
          .from(schema.yogaEnrolments)
          .where(eq(schema.yogaEnrolments.id, enrolment.id))
          .limit(1);
        enrolmentStatus = current?.status ?? null;
        canRenew = !!current && renewable(current.endsAt, now);
      }
      const decision = decidePriorOrder(prior ?? null, price, now, payments, enrolmentStatus, canRenew);
      if (decision === 'already_enrolled') return reply.code(409).send({ error: 'already_enrolled' });
      if (decision === 'payment_pending') return reply.code(409).send({ error: 'payment_pending' });
      if (prior && decision === 'confirm_prior') {
        const captured = payments?.find((p) => p.status === 'captured');
        const confirmed = await confirmYogaPayment(prior.providerOrderId, {
          providerPaymentId: captured?.id,
          amount: captured?.amount,
          currency: captured?.currency,
          log: { info: (m) => req.log.info(m), error: (e) => req.log.error(e) },
        });
        if (confirmed === 'mismatch' || confirmed === 'missing') {
          req.log.error({ yogaPaymentId: prior.id, result: confirmed }, 'yoga enrol could not confirm earlier payment');
          return reply.code(409).send({ error: 'payment_review' });
        }
        return reply.code(409).send({ error: 'already_enrolled' });
      }
      if (prior && decision === 'reuse') {
        return reply.code(201).send({
          paymentId: prior.id,
          razorpayOrderId: prior.providerOrderId,
          amount: prior.amount,
          currency: prior.currency,
          keyId: razorpayKeyId,
          courseTitle: course.title,
        });
      }

      const paymentId = randomUUID();
      let providerOrderId: string;
      try {
        const created = await razorpay.createOrder({
          amount: price,
          currency: 'INR',
          receipt: `YOGA-${paymentId.slice(0, 8)}`,
          notes: { yogaPaymentId: paymentId },
        });
        providerOrderId = created.providerOrderId;
        await db!.insert(schema.yogaPayments).values({
          id: paymentId,
          enrolmentId: enrolment.id,
          providerOrderId,
          amount: price,
          months,
          currency: 'INR',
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
        amount: price,
        currency: 'INR',
        keyId: razorpayKeyId,
        courseTitle: course.title,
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
      return { status: result };
    },
  );
}
