import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { and, asc, desc, eq } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getUserId, requireAuth } from '../lib/auth';
import { requireUuidParams } from '../lib/uuid-params';
import {
  EMPTY_SUMMARY,
  hasPurchased,
  serializeReview,
  summaryFor,
  type PublicReview,
} from '../lib/reviews';

function userIdOf(req: FastifyRequest): string {
  return (req as FastifyRequest & { userId?: string }).userId!;
}

const SORTS = ['recent', 'helpful', 'highest', 'lowest'] as const;
type Sort = (typeof SORTS)[number];

const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(10),
  offset: z.coerce.number().int().min(0).default(0),
  sort: z.enum(SORTS).default('recent'),
  rating: z.coerce.number().int().min(1).max(5).optional(),
});

const upsertSchema = z.object({
  productId: z.string().uuid(),
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(120).optional().nullable(),
  body: z.string().trim().max(4000).optional().nullable(),
});

export async function reviewRoutes(app: FastifyInstance) {
  app.addHook('preHandler', requireUuidParams);
  /**
   * Public review list + rating summary for a product. Anonymous callers see only
   * approved reviews; a signed-in caller additionally sees their own row whatever its
   * moderation status, so the PDP can tell them it is awaiting approval instead of
   * appearing to have lost it.
   */
  app.get<{ Params: { productId: string }; Querystring: Record<string, string> }>(
    '/v1/products/:productId/reviews',
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const q = listQuery.safeParse(req.query);
      if (!q.success) return reply.code(400).send({ error: 'invalid query' });
      const { limit, offset, sort, rating } = q.data;

      const viewerId = await getUserId(req);
      const summary = await summaryFor(req.params.productId);

      const order =
        sort === 'highest'
          ? [desc(schema.productReviews.rating), desc(schema.productReviews.createdAt)]
          : sort === 'lowest'
            ? [asc(schema.productReviews.rating), desc(schema.productReviews.createdAt)]
            : // 'helpful' has no vote model yet — verified buyers with written detail are the
              // closest proxy, and it keeps the sort option stable if votes land later.
              sort === 'helpful'
              ? [
                  desc(schema.productReviews.isVerifiedPurchase),
                  desc(schema.productReviews.createdAt),
                ]
              : [desc(schema.productReviews.createdAt)];

      const filters = [
        eq(schema.productReviews.productId, req.params.productId),
        eq(schema.productReviews.status, 'approved' as const),
      ];
      if (rating) filters.push(eq(schema.productReviews.rating, rating));

      const rows = await db
        .select()
        .from(schema.productReviews)
        .where(and(...filters))
        .orderBy(...order)
        .limit(limit)
        .offset(offset);

      const reviews: PublicReview[] = rows.map((r) => serializeReview(r, viewerId));

      // Pin the viewer's own review to the top of the first page when moderation is
      // still holding it back — otherwise it is already in `rows` and would duplicate.
      let mine: PublicReview | null = null;
      if (viewerId) {
        const [own] = await db
          .select()
          .from(schema.productReviews)
          .where(
            and(
              eq(schema.productReviews.productId, req.params.productId),
              eq(schema.productReviews.customerId, viewerId),
            ),
          )
          .limit(1);
        if (own) {
          mine = serializeReview(own, viewerId);
          if (own.status !== 'approved' && offset === 0) reviews.unshift(mine);
        }
      }

      return {
        summary,
        reviews,
        mine,
        hasMore:
          offset + rows.length < (rating ? (summary.distribution[rating - 1] ?? 0) : summary.count),
      };
    },
  );

  /** Summary only — cheap enough for cards and collection grids. */
  app.get<{ Params: { productId: string } }>(
    '/v1/products/:productId/reviews/summary',
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      return summaryFor(req.params.productId).catch(() => EMPTY_SUMMARY);
    },
  );

  app.register(async (customer) => {
    customer.addHook('preHandler', requireAuth);

    /** Can the signed-in customer review this product, and have they already? */
    customer.get<{ Querystring: { productId?: string } }>(
      '/v1/account/reviews/eligibility',
      async (req, reply) => {
        if (!db) return reply.code(503).send({ error: 'database not configured' });
        const productId = (req.query.productId ?? '').trim();
        if (!z.string().uuid().safeParse(productId).success) {
          return reply.code(400).send({ error: 'invalid productId' });
        }
        const userId = userIdOf(req);
        const [existing] = await db
          .select()
          .from(schema.productReviews)
          .where(
            and(
              eq(schema.productReviews.productId, productId),
              eq(schema.productReviews.customerId, userId),
            ),
          )
          .limit(1);
        return {
          // Any signed-in customer may write; purchasing only changes the badge and
          // whether the review skips the moderation queue.
          canReview: true,
          verifiedPurchase: await hasPurchased(userId, productId),
          existing: existing ? serializeReview(existing, userId) : null,
        };
      },
    );

    /**
     * Create or replace the customer's review for a product. Verified purchasers are
     * auto-approved; everyone else lands in the moderation queue. Editing an approved
     * review sends it back to pending unless the author is a verified purchaser, so
     * approved text can't be swapped for something else after the fact.
     */
    customer.post('/v1/account/reviews', async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });
      const parsed = upsertSchema.safeParse(req.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'invalid', details: parsed.error.flatten() });
      }
      const { productId, rating, title, body } = parsed.data;
      const userId = userIdOf(req);

      const [product] = await db
        .select({ id: schema.products.id, status: schema.products.status })
        .from(schema.products)
        .where(eq(schema.products.id, productId))
        .limit(1);
      if (!product || product.status !== 'active') return reply.code(404).send({ error: 'not found' });

      const verified = await hasPurchased(userId, productId);
      const [profile] = await db
        .select({ fullName: schema.profiles.fullName })
        .from(schema.profiles)
        .where(eq(schema.profiles.id, userId))
        .limit(1);

      const values = {
        productId,
        customerId: userId,
        rating,
        title: title?.trim() || null,
        body: body?.trim() || null,
        authorName: profile?.fullName ?? null,
        isVerifiedPurchase: verified,
        status: (verified ? 'approved' : 'pending') as 'approved' | 'pending',
        updatedAt: new Date(),
      };

      // One review per customer per product — a second submit edits the first.
      const [row] = await db
        .insert(schema.productReviews)
        .values(values)
        .onConflictDoUpdate({
          target: [schema.productReviews.customerId, schema.productReviews.productId],
          set: {
            rating: values.rating,
            title: values.title,
            body: values.body,
            authorName: values.authorName,
            isVerifiedPurchase: values.isVerifiedPurchase,
            status: values.status,
            updatedAt: values.updatedAt,
          },
        })
        .returning();
      if (!row) return reply.code(500).send({ error: 'could not save review' });

      return reply.code(201).send(serializeReview(row, userId));
    });

    customer.delete<{ Params: { productId: string } }>(
      '/v1/account/reviews/:productId',
      async (req, reply) => {
        if (!db) return reply.code(503).send({ error: 'database not configured' });
        // Scoping the delete by customer_id is what enforces ownership — the API
        // connects as the table owner, so RLS does not apply to this connection.
        await db
          .delete(schema.productReviews)
          .where(
            and(
              eq(schema.productReviews.productId, req.params.productId),
              eq(schema.productReviews.customerId, userIdOf(req)),
            ),
          );
        return reply.code(204).send();
      },
    );
  });
}
