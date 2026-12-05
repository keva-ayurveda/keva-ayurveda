/**
 * Public conversion-signal relay: the storefront's server-side copy of a Meta Pixel event.
 *
 * apps/storefront/lib/pixel-beacon.ts posts here for every funnel event above Purchase. This
 * forwards it to the Conversions API carrying the same `event_id` the browser used, so Meta
 * collapses the pair into one event and the copy that survives an ad blocker is the one that
 * counts.
 *
 * ── Why this endpoint is safe to expose ──
 *
 * It is unauthenticated, because the shoppers it reports on are anonymous. Everything that
 * could be abused is therefore either rejected or re-derived server-side:
 *
 *   - Purchase is not an accepted event name. Revenue is reported only by sendPurchaseEvent,
 *     from a committed order row. Nothing a browser says can create a sale.
 *   - No monetary field is read from the request. `contents` carries handles and quantities;
 *     prices come from our own catalogue in sendSignalEvent.
 *   - Rate limited well below what a real shopper generates, so the cost of flooding it is
 *     bounded and the blast radius is noise in the upper funnel rather than fake revenue.
 *
 * The residual risk is somebody inflating ViewContent counts. That is worth accepting for the
 * attribution the endpoint buys back; the alternative — signing every event — would need a
 * shared secret in a public bundle, which is not a secret.
 *
 * ── Consent ──
 *
 * DPDP makes advertising tracking opt-in, and the server copy is tracking just as much as the
 * browser one. Nothing is forwarded unless the body says `consent: { ads: true }`, which
 * packages/analytics sets from the shopper's banner answer (ServerEventBody). A client that
 * omits it — a stale bundle, or a beacon written by hand — sends nothing to Meta: the failure
 * mode is lost attribution, never tracking without consent. On a sensitive catalogue
 * meta-capi.ts additionally strips product ids, search terms and the URL path.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { SIGNAL_EVENTS, sendSignalEventDetached } from '../lib/meta-capi';

/** Long enough for a UUID; anything longer is not an id we minted. */
const EVENT_ID = z.string().min(8).max(64);

const bodySchema = z.object({
  event: z.enum(SIGNAL_EVENTS),
  eventId: EVENT_ID,
  contents: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        quantity: z.number().int().positive().max(100).default(1),
      }),
    )
    .max(50)
    .default([]),
  searchString: z.string().max(200).optional(),
  sourceUrl: z.string().url().max(2000).optional(),
  /** Meta's own first-party ids, read from document.cookie by the beacon. */
  fbp: z.string().max(200).optional(),
  fbc: z.string().max(500).optional(),
  /** The shopper's banner answer for advertising. Absent means no consent. */
  consent: z.object({ ads: z.boolean() }).optional(),
});

export async function eventRoutes(app: FastifyInstance) {
  app.post(
    '/v1/events',
    {
      /**
       * A busy shopper browsing quickly generates maybe a dozen of these a minute. 60 leaves
       * generous headroom while still capping what a single address can push into the pixel.
       */
      config: { rateLimit: { max: 60, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const body = bodySchema.safeParse(req.body);
      // 204 on a malformed body as well: this is a beacon, the browser ignores the response,
      // and a 400 would only fill the logs with noise from stale clients after a deploy.
      if (!body.success) return reply.code(204).send();
      // Same silent 204 for "no consent": the browser cannot act on it, and a 4xx would only
      // look like a bug in every devtools Network tab of a shopper who said no.
      if (body.data.consent?.ads !== true) return reply.code(204).send();

      /**
       * `req.ip` is Render's load balancer — Fastify is constructed without `trustProxy`, the
       * same reason checkout.ts reaches for this header. The first hop of X-Forwarded-For is
       * the client as the edge saw it, which is what Meta wants to match on.
       */
      const forwarded = (req.headers['x-forwarded-for'] as string | undefined)
        ?.split(',')[0]
        ?.trim();

      /**
       * Meta raises an active diagnostic on any server event without an `event_source_url`, so
       * never send one without a URL. The beacon reports `window.location.href`; a stale client
       * that predates that, or one whose URL failed validation, still has a Referer naming the
       * page it fired from, and sendSignalEvent falls back to the site root beyond that.
       */
      const referer = (req.headers.referer as string | undefined)?.slice(0, 2000);

      sendSignalEventDetached(
        {
          eventName: body.data.event,
          eventId: body.data.eventId,
          contents: body.data.contents,
          searchString: body.data.searchString ?? null,
          sourceUrl: body.data.sourceUrl ?? referer ?? null,
          client: {
            ip: forwarded ?? null,
            userAgent: (req.headers['user-agent'] as string | undefined) ?? null,
            fbp: body.data.fbp ?? null,
            fbc: body.data.fbc ?? null,
            adsConsent: true,
          },
        },
        req.log,
      );

      return reply.code(204).send();
    },
  );
}
