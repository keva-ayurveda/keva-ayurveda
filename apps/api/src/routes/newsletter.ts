import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { zEmail } from '../lib/validators';
import { eq, ne } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { mailDetached } from '../lib/emails/context';
import { esc } from '../lib/emails/layout';
import { brand } from '../lib/brand';
import { sendNewsletterWelcome } from '../lib/emails/newsletter-welcome';
import { verifyUnsubscribeToken } from '../lib/newsletter';

/**
 * Where on the site the address was captured. Kept as a closed set rather than free
 * text because the value is rendered verbatim in the admin activity feed — an open
 * field lets an anonymous caller write whatever they like into staff-facing UI.
 */
const SOURCES = ['footer_band', 'popup', 'checkout', 'account'] as const;

const subscribeSchema = z.object({
  email: zEmail,
  source: z.enum(SOURCES).default('footer_band'),
});

/** Bare confirmation page for links opened from an inbox. No session, no storefront round-trip. */
function unsubscribePage(heading: string, message: string): string {
  const site = brand.siteUrl;
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${heading}</title>
</head>
<body style="margin:0;background:#FAFAF9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
  <div style="max-width:460px;margin:14vh auto;padding:0 24px;text-align:center">
    <div style="font-family:Georgia,'Times New Roman',serif;font-size:19px;letter-spacing:.22em;color:${brand.colors.ink};font-weight:600">${esc(brand.name.toUpperCase())}</div>
    <h1 style="font-family:Georgia,'Times New Roman',serif;font-size:25px;color:#1C1917;margin:26px 0 8px;font-weight:600">${heading}</h1>
    <p style="font-size:14.5px;line-height:1.6;color:#57534E;margin:0 0 26px">${message}</p>
    <a href="${site}" style="display:inline-block;background:#1C1917;color:#fff;text-decoration:none;font-size:12.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;padding:14px 32px;border-radius:999px">Back to the shop</a>
  </div>
</body></html>`;
}

/** Public newsletter signup and unsubscribe. */
export async function newsletterRoutes(app: FastifyInstance) {
  // Gmail's one-click unsubscribe POSTs `List-Unsubscribe=One-Click` as urlencoded form data.
  // Fastify ships no parser for that type and would 415 before the handler ran. The token lives
  // in the query string, so the body is discarded. Scoped to this plugin, not the whole API.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_req, _body, done) => done(null, undefined),
  );

  /**
   * POST /v1/newsletter — add an address to the list.
   *
   * Always answers `{ status: 'subscribed' }` for a well-formed address, whether or not
   * the row already existed: telling the caller "already on the list" would turn this
   * into an oracle for checking who has subscribed.
   */
  app.post(
    '/v1/newsletter',
    {
      config: {
        // Far more than a real visitor needs, far less than the global 100/min — the
        // endpoint is unauthenticated, writes a row and sends mail, so it gets its own
        // tighter bucket.
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (req, reply) => {
      if (!db) return reply.code(503).send({ error: 'database not configured' });

      const parsed = subscribeSchema.safeParse(req.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid email' });
      const { email, source } = parsed.data;

      // `setWhere` is what makes the welcome mail safe to send from here. An address that is
      // already subscribed matches no row to update, so RETURNING comes back empty and nobody
      // gets mailed twice for resubmitting the form. A previously unsubscribed address is
      // reactivated and does get a fresh welcome, which is the right read of them opting back in.
      //
      // `source` is deliberately left alone on reactivation so the row keeps its original
      // acquisition point, and created_at is untouched so the admin feed doesn't re-announce
      // someone who has been a subscriber for a year.
      const [row] = await db
        .insert(schema.newsletterSubscribers)
        .values({ email, source, status: 'subscribed' })
        .onConflictDoUpdate({
          target: schema.newsletterSubscribers.email,
          set: { status: 'subscribed' },
          setWhere: ne(schema.newsletterSubscribers.status, 'subscribed'),
        })
        .returning({ id: schema.newsletterSubscribers.id });

      // Detached: a slow or failing Resend call must not hold up the form or turn a stored
      // subscription into an error the visitor sees.
      if (row) {
        mailDetached(() => sendNewsletterWelcome(email, req.log), req.log);
      }

      return { status: 'subscribed' as const };
    },
  );

  /**
   * GET /v1/newsletter/unsubscribe?token=… — the link in the footer of newsletter mail.
   *
   * GET is what an inbox click produces, so it has to be the working path even though it
   * mutates. The token is single-purpose and unguessable, which is what keeps a crawler
   * prefetching the link from being able to unsubscribe an arbitrary address.
   */
  app.get<{ Querystring: { token?: string } }>(
    '/v1/newsletter/unsubscribe',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const email = verifyUnsubscribeToken(req.query.token ?? '');
      if (!email) {
        return reply
          .code(400)
          .type('text/html; charset=utf-8')
          .send(
            unsubscribePage(
              'That link has expired',
              'We could not read that unsubscribe link. Reply to any of our emails and we will take you off the list by hand.',
            ),
          );
      }

      if (db) {
        await db
          .update(schema.newsletterSubscribers)
          .set({ status: 'unsubscribed' })
          .where(eq(schema.newsletterSubscribers.email, email));
      }

      return reply
        .type('text/html; charset=utf-8')
        .send(
          unsubscribePage(
            "You're unsubscribed",
            // Only ever an address we signed ourselves, and zod validated it at subscribe time —
            // escaped anyway, because "it can't contain markup" is one refactor away from false.
            `We won't email ${esc(email)} about drops or offers again. Order updates for anything you buy will still come through.`,
          ),
        );
    },
  );

  /**
   * POST /v1/newsletter/unsubscribe — the same action for Gmail and Yahoo's one-click control,
   * which POSTs to the List-Unsubscribe URL and expects a bare 200 rather than a page.
   */
  app.post<{ Querystring: { token?: string } }>(
    '/v1/newsletter/unsubscribe',
    { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
    async (req, reply) => {
      const email = verifyUnsubscribeToken(req.query.token ?? '');
      if (!email) return reply.code(400).send({ error: 'invalid token' });
      if (db) {
        await db
          .update(schema.newsletterSubscribers)
          .set({ status: 'unsubscribed' })
          .where(eq(schema.newsletterSubscribers.email, email));
      }
      return { status: 'unsubscribed' as const };
    },
  );
}
