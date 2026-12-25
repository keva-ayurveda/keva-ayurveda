/**
 * The admin activity feed — everything that happened on the storefront, in one list.
 *
 * There is deliberately no `notifications` table behind this. The feed is assembled on read from
 * the rows the store already writes (an order, a return request, a review…), for three reasons:
 *
 *   1. It cannot drift. A feed fed by explicit `insert into notifications` calls is only as
 *      complete as the developer who remembered to add the call at every one of ~a dozen write
 *      sites, and it silently loses whatever a future code path forgets.
 *   2. It works backwards. Turning this on shows the store's whole history, not an empty list
 *      that starts filling from the deploy.
 *   3. Nothing in checkout, returns or reviews has to change to support it, so shipping a
 *      notification centre cannot break taking money.
 *
 * The cost is that "read" has nowhere natural to live, which is what staff_members
 * .notifications_seen_at (bulk watermark) and admin_notification_reads (single items) are for.
 */
import { desc, eq, isNotNull, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';

export type ActivityType =
  | 'order_placed'
  | 'order_cancelled'
  | 'return_requested'
  | 'review_submitted'
  | 'customer_signup'
  | 'newsletter_signup'
  | 'message_failed'
  | 'appointment_requested';

export interface AdminNotification {
  /** Stable synthetic id, '<type>:<entity uuid>' — what a read mark is stored against. */
  key: string;
  type: ActivityType;
  title: string;
  body: string | null;
  /** When the event happened, ISO. The feed's only sort key. */
  at: string;
  /** Admin route to open, or null when the event has no detail page. */
  href: string | null;
  read: boolean;
  /** True when someone still has to do something about it — drives the amber dot. */
  attention: boolean;
}

/**
 * How many rows to pull per source before merging. The feed is a merge of eight independent
 * time-ordered streams, so to be sure of the newest N overall we need N from each. 100 covers
 * more than a fortnight of a busy day for this store, and the unread count is computed over the
 * merged pool, so a backlog only under-reports past ~100 events of a single kind.
 */
const POOL = 100;

const inr = (paise: number) => '₹' + Math.round(paise / 100).toLocaleString('en-IN');

/** Best available human label for an order: who it shipped to, else how to reach them. */
function orderWho(shippingAddress: unknown, email: string | null, phone: string | null): string | null {
  const name =
    shippingAddress && typeof shippingAddress === 'object'
      ? ((shippingAddress as { name?: string }).name ?? null)
      : null;
  return name?.trim() || email || phone || null;
}

function joinBody(...parts: (string | null | undefined)[]): string | null {
  const kept = parts.filter((p): p is string => !!p && p.trim().length > 0);
  return kept.length ? kept.join(' · ') : null;
}

/** Reason codes are stored as free text but read as slugs; render them as prose. */
function humanize(s: string): string {
  const spaced = s.replace(/_/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** 42P01 undefined_table (postgres-js puts the SQLSTATE on `code`; wrappers on `cause.code`). */
function isMissingTable(err: unknown): boolean {
  const e = err as { code?: unknown; cause?: { code?: unknown } } | null;
  return (e?.code ?? e?.cause?.code) === '42P01';
}

interface FeedResult {
  items: AdminNotification[];
  /** Unread across the whole merged pool, not just the returned page. */
  unread: number;
  /** The staff member's "mark all as read" watermark, ISO, or null if they never have. */
  seenAt: string | null;
}

/**
 * Build one staff member's feed.
 *
 * `limit` bounds what is returned; the unread count is always computed over the full pool so the
 * bell badge doesn't change when the panel asks for fewer rows than the page does.
 */
export async function buildActivityFeed(
  staffId: string,
  opts: { limit?: number; types?: ActivityType[] } = {},
): Promise<FeedResult> {
  if (!db) return { items: [], unread: 0, seenAt: null };

  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const want = opts.types?.length ? new Set<ActivityType>(opts.types) : null;
  const on = (t: ActivityType) => !want || want.has(t);

  // Deliberately batched rather than one nine-way Promise.all. DATABASE_URL points at Supabase's
  // session-mode pooler (15 clients for the whole project) and postgres-js opens up to 10
  // connections; a single feed request fanning out nine ways can take most of the pool and
  // starve concurrent requests — which is exactly how this first ran, and it hit EMAXCONNSESSION.
  // Three at a time keeps it to three round trips at a fraction of the connection pressure.
  const [staff, readRows, placed] = await Promise.all([
    db
      .select({ seenAt: schema.staffMembers.notificationsSeenAt })
      .from(schema.staffMembers)
      .where(eq(schema.staffMembers.userId, staffId))
      .limit(1),

    // Newest-read-first with a ceiling: "mark all as read" prunes these rows, so in normal use
    // there are a handful. Someone who only ever clicks individual items would otherwise grow
    // this set without limit and pay for all of it on every 60s poll — and the rows that could
    // still match the newest-POOL window are the most recently read ones anyway.
    db
      .select({ key: schema.adminNotificationReads.key })
      .from(schema.adminNotificationReads)
      .where(eq(schema.adminNotificationReads.staffId, staffId))
      .orderBy(desc(schema.adminNotificationReads.readAt))
      .limit(1000),

    // Orders: placedAt, not createdAt — a cart that reached the payment screen and was abandoned
    // has an orders row but never became an order anyone needs to hear about.
    on('order_placed')
      ? db
          .select({
            id: schema.orders.id,
            orderNumber: schema.orders.orderNumber,
            totalAmount: schema.orders.totalAmount,
            paymentMethod: schema.orders.paymentMethod,
            email: schema.orders.email,
            phone: schema.orders.phone,
            shippingAddress: schema.orders.shippingAddress,
            placedAt: schema.orders.placedAt,
          })
          .from(schema.orders)
          .where(isNotNull(schema.orders.placedAt))
          .orderBy(desc(schema.orders.placedAt))
          .limit(POOL)
      : [],
  ]);

  const [cancelled, returns, reviews] = await Promise.all([
    on('order_cancelled')
      ? db
          .select({
            id: schema.orders.id,
            orderNumber: schema.orders.orderNumber,
            totalAmount: schema.orders.totalAmount,
            paymentStatus: schema.orders.paymentStatus,
            cancelledAt: schema.orders.cancelledAt,
          })
          .from(schema.orders)
          .where(isNotNull(schema.orders.cancelledAt))
          .orderBy(desc(schema.orders.cancelledAt))
          .limit(POOL)
      : [],

    on('return_requested')
      ? db
          .select({
            id: schema.returnRequests.id,
            orderNumber: schema.orders.orderNumber,
            reason: schema.returnRequests.reason,
            refundAmount: schema.returnRequests.refundAmount,
            status: schema.returnRequests.status,
            requestedAt: schema.returnRequests.requestedAt,
          })
          .from(schema.returnRequests)
          .innerJoin(schema.orders, eq(schema.returnRequests.orderId, schema.orders.id))
          .orderBy(desc(schema.returnRequests.requestedAt))
          .limit(POOL)
      : [],

    on('review_submitted')
      ? db
          .select({
            id: schema.productReviews.id,
            rating: schema.productReviews.rating,
            status: schema.productReviews.status,
            authorName: schema.productReviews.authorName,
            productTitle: schema.products.title,
            createdAt: schema.productReviews.createdAt,
          })
          .from(schema.productReviews)
          .innerJoin(schema.products, eq(schema.productReviews.productId, schema.products.id))
          .orderBy(desc(schema.productReviews.createdAt))
          .limit(POOL)
      : [],
  ]);

  const [signups, subscribers, failedMessages] = await Promise.all([
    // Staff accounts are profiles too; they are not customers signing up.
    on('customer_signup')
      ? db
          .select({
            id: schema.profiles.id,
            fullName: schema.profiles.fullName,
            email: schema.profiles.email,
            phone: schema.profiles.phone,
            marketingOptIn: schema.profiles.marketingOptIn,
            createdAt: schema.profiles.createdAt,
          })
          .from(schema.profiles)
          .where(
            sql`not exists (select 1 from ${schema.staffMembers} where ${schema.staffMembers.userId} = ${schema.profiles.id})`,
          )
          .orderBy(desc(schema.profiles.createdAt))
          .limit(POOL)
      : [],

    on('newsletter_signup')
      ? db
          .select({
            id: schema.newsletterSubscribers.id,
            email: schema.newsletterSubscribers.email,
            source: schema.newsletterSubscribers.source,
            createdAt: schema.newsletterSubscribers.createdAt,
          })
          .from(schema.newsletterSubscribers)
          .orderBy(desc(schema.newsletterSubscribers.createdAt))
          .limit(POOL)
      : [],

    // A customer who never got their shipping message will ask support instead — that is the
    // one notification-log state worth surfacing outside the order it belongs to.
    on('message_failed')
      ? db
          .select({
            id: schema.notificationLog.id,
            orderId: schema.notificationLog.orderId,
            channel: schema.notificationLog.channel,
            template: schema.notificationLog.template,
            recipient: schema.notificationLog.recipient,
            errorMessage: schema.notificationLog.errorMessage,
            errorCode: schema.notificationLog.errorCode,
            createdAt: schema.notificationLog.createdAt,
          })
          .from(schema.notificationLog)
          .where(eq(schema.notificationLog.status, 'failed'))
          .orderBy(desc(schema.notificationLog.createdAt))
          .limit(POOL)
      : [],
  ]);

  // Its own round trip, after the batches above (see the pool note). Bookings live in a table from
  // migration 0006: a database without it yet shows the rest of the feed rather than failing.
  const appointments = on('appointment_requested')
    ? await db
        .select({
          id: schema.appointments.id,
          kind: schema.appointments.kind,
          source: schema.appointments.source,
          status: schema.appointments.status,
          name: schema.appointments.name,
          phone: schema.appointments.phone,
          location: schema.appointments.location,
          preferredDate: schema.appointments.preferredDate,
          createdAt: schema.appointments.createdAt,
        })
        .from(schema.appointments)
        .orderBy(desc(schema.appointments.createdAt))
        .limit(POOL)
        .catch((err: unknown) => {
          if (isMissingTable(err)) return [];
          throw err;
        })
    : [];

  const seenAt = staff[0]?.seenAt ?? null;
  const readKeys = new Set(readRows.map((r) => r.key));

  const pool: AdminNotification[] = [];
  const push = (
    type: ActivityType,
    id: string,
    at: Date | null,
    fields: { title: string; body: string | null; href: string | null; attention?: boolean },
  ) => {
    if (!at) return;
    const key = `${type}:${id}`;
    pool.push({
      key,
      type,
      title: fields.title,
      body: fields.body,
      at: at.toISOString(),
      href: fields.href,
      read: readKeys.has(key) || (!!seenAt && at.getTime() <= seenAt.getTime()),
      attention: fields.attention ?? false,
    });
  };

  for (const o of placed) {
    push('order_placed', o.id, o.placedAt, {
      title: `New order ${o.orderNumber}`,
      body: joinBody(
        inr(o.totalAmount),
        o.paymentMethod === 'cod' ? 'Cash on delivery' : 'Prepaid',
        orderWho(o.shippingAddress, o.email, o.phone),
      ),
      href: `/orders/${o.id}`,
      // Every new order needs packing; COD additionally needs confirming before it ships.
      attention: true,
    });
  }

  for (const o of cancelled) {
    push('order_cancelled', o.id, o.cancelledAt, {
      title: `Order ${o.orderNumber} cancelled`,
      body: joinBody(
        inr(o.totalAmount),
        o.paymentStatus === 'refunded' || o.paymentStatus === 'partially_refunded'
          ? 'Refund issued'
          : null,
      ),
      href: `/orders/${o.id}`,
    });
  }

  for (const r of returns) {
    push('return_requested', r.id, r.requestedAt, {
      title: `Return requested on ${r.orderNumber}`,
      body: joinBody(humanize(r.reason), r.refundAmount ? `${inr(r.refundAmount)} to refund` : null),
      href: `/returns/${r.id}`,
      // Only while nobody has decided yet; an approved return is already someone's job.
      attention: r.status === 'requested',
    });
  }

  for (const r of reviews) {
    push('review_submitted', r.id, r.createdAt, {
      title: `${r.rating}★ review on ${r.productTitle}`,
      body: joinBody(
        r.authorName,
        r.status === 'pending' ? 'Waiting for moderation' : null,
        r.status === 'rejected' ? 'Rejected' : null,
      ),
      href: '/reviews',
      attention: r.status === 'pending',
    });
  }

  for (const c of signups) {
    push('customer_signup', c.id, c.createdAt, {
      title: `${c.fullName?.trim() || c.email || c.phone || 'Someone'} created an account`,
      body: joinBody(
        c.fullName ? c.email || c.phone : null,
        c.marketingOptIn ? 'Opted in to marketing' : null,
      ),
      href: `/customers/${c.id}`,
    });
  }

  for (const s of subscribers) {
    push('newsletter_signup', s.id, s.createdAt, {
      title: `${s.email} joined the newsletter`,
      body: s.source ? humanize(s.source) : null,
      href: null,
    });
  }

  for (const m of failedMessages) {
    push('message_failed', m.id, m.createdAt, {
      title: `${m.channel === 'whatsapp' ? 'WhatsApp' : m.channel === 'sms' ? 'SMS' : 'Email'} to ${m.recipient} failed`,
      body: joinBody(humanize(m.template), m.errorMessage || (m.errorCode && `Error ${m.errorCode}`)),
      href: m.orderId ? `/orders/${m.orderId}` : null,
      attention: true,
    });
  }

  for (const a of appointments) {
    const what = a.kind === 'enquiry' ? 'Enquiry' : a.kind === 'callback' ? 'Call-back request' : 'Appointment request';
    // No topic here: it can describe a health concern, and the feed is a glanceable list.
    push('appointment_requested', a.id, a.createdAt, {
      title: `${what} from ${a.name?.trim() || a.phone || 'a customer'}`,
      body: joinBody(
        a.source === 'chatbot' ? 'Website chat' : a.source === 'website' ? 'Website' : 'WhatsApp',
        a.location,
        a.preferredDate
          ? new Date(`${a.preferredDate}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })
          : null,
      ),
      // Enquiries and call-backs have their own admin page; Appointments lists bookings only.
      // appointments (Keva-owned module, see APPOINTMENTS.md)
      href: a.kind === 'appointment' ? `/appointments?id=${a.id}` : `/appointments/enquiries?id=${a.id}`,
      // Until someone confirms, cancels or closes it.
      attention: a.status === 'new',
    });
  }

  pool.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const window = pool.slice(0, POOL);

  return {
    items: window.slice(0, limit),
    unread: window.reduce((n, item) => n + (item.read ? 0 : 1), 0),
    seenAt: seenAt?.toISOString() ?? null,
  };
}

/** Flag specific feed items as read for one staff member. Idempotent. */
export async function markNotificationsRead(staffId: string, keys: string[]): Promise<void> {
  if (!db || !keys.length) return;
  const unique = [...new Set(keys)].slice(0, 500);
  await db
    .insert(schema.adminNotificationReads)
    .values(unique.map((key) => ({ staffId, key })))
    .onConflictDoNothing();
}

/**
 * Clear everything for one staff member.
 *
 * Moving the watermark to now makes every existing item read, which makes their per-item rows
 * redundant — so they are dropped in the same breath rather than accumulating forever. Rows for
 * events *after* the watermark can't exist yet, so nothing is lost.
 */
export async function markAllNotificationsRead(staffId: string): Promise<string> {
  const seenAt = new Date();
  if (!db) return seenAt.toISOString();
  await db
    .update(schema.staffMembers)
    .set({ notificationsSeenAt: seenAt })
    .where(eq(schema.staffMembers.userId, staffId));
  await db
    .delete(schema.adminNotificationReads)
    .where(eq(schema.adminNotificationReads.staffId, staffId));
  return seenAt.toISOString();
}
