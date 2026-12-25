import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sql, type SQL } from 'drizzle-orm';
import { db } from '@store/db';
import { perm } from '../lib/admin-route';
import { isFeatureEnabled } from '../lib/feature-flags';
import {
  REPORT_TIME_ZONE,
  averageOrderValue,
  isIsoDate,
  istDateOf,
  listDays,
  nullableHours,
  resolveReportRange,
  toNumber,
  zeroFillDaily,
} from '../lib/report-range';

/**
 * Reports: sales, conversion and stock dashboard (ADM-07). Contract: docs/store-operations.md §5.
 * Registered inside adminRoutes, so every route here must pass perm('<permission>').
 *
 * What counts as a sale
 * ---------------------
 * An order is a sale from the moment the engine confirms it, which is when `placed_at` is set:
 *   - prepaid: when the payment is captured (confirmOrderPaid: payment_status → paid);
 *   - COD without an advance: at checkout (payment_status cod_pending);
 *   - COD with an advance: when the advance is captured (pending → cod_pending).
 * COD is booked on confirmation, not on cash collection, the point at which the engine commits
 * the order to fulfilment. A sale is dated by `placed_at`, in IST. Not sales:
 *   - cancelled orders (status 'cancelled'), and with them their refunds, so a cancelled and
 *     refunded order nets to nothing rather than to a negative figure;
 *   - orders never confirmed (payment pending, failed or voided);
 *   - COD orders whose cash was never collected because the parcel came back or was lost
 *     (still cod_pending, delivery_status rto or failed).
 *
 * Gross is the order total the customer was charged (after discounts, with tax and shipping).
 * Refunds are `processed` refund rows on those orders, counted on the IST day the refund was
 * made, whichever period the order itself fell in. Net = gross − refunds. AOV = gross ÷ orders,
 * the average order as charged, so a refund on an older order does not skew this period's
 * average.
 */

const isoDate = z.string().refine(isIsoDate, 'Use a real YYYY-MM-DD date');
const summaryQuery = z.object({ from: isoDate.optional(), to: isoDate.optional() });

/**
 * A whole number from settings JSON within the bounds the inventory settings accept, or the
 * documented default (docs/store-operations.md §1).
 */
function intSetting(value: unknown, fallback: number, max: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : fallback;
}

/** The time zone as a SQL literal: a constant, so it is inlined rather than sent as a parameter. */
const TZ = sql.raw(`'${REPORT_TIME_ZONE}'`);

/**
 * The orders that count as sales (see the header comment), for an `orders` row aliased `o`.
 * Each query adds its own period filter.
 */
const IS_SALE = sql`(
  o.placed_at is not null
  and o.status <> 'cancelled'
  and o.payment_status in ('paid', 'cod_pending', 'partially_refunded', 'refunded')
  and not (
    o.payment_method = 'cod' and o.payment_status = 'cod_pending'
    and o.delivery_status in ('rto', 'failed')
  )
)`;

type Row = Record<string, unknown>;

async function rows(query: SQL): Promise<Row[]> {
  return (await db.execute(query)) as unknown as Row[];
}

export async function reportAdminRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { from?: string; to?: string } }>(
    '/v1/admin/reports/summary',
    perm('report.read'),
    async (req, reply) => {
      const query = summaryQuery.safeParse(req.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid', details: query.error.flatten() });
      const now = new Date();
      const resolved = resolveReportRange(query.data, now);
      if (!resolved.ok) return reply.code(400).send({ error: resolved.error, maxDays: resolved.maxDays });
      if (!db) return reply.code(503).send({ error: 'database not configured' });

      const range = resolved.range;
      const start = range.start.toISOString();
      const end = range.end.toISOString();
      const prevStart = range.previous.start.toISOString();
      const today = istDateOf(now);

      const [settingsRow] = await rows(sql`select value from settings where key = 'inventory'`);
      const inv = (settingsRow?.value ?? {}) as Record<string, unknown>;
      const lowStockThreshold = intSetting(inv.lowStockThreshold, 5, 100_000);
      const expiryWarningDays = intSetting(inv.expiryWarningDays, 90, 3650);

      const [salesRows, refundRows, dailyRows, topRows, funnelRows, snapshotRows] = await Promise.all([
        // Sales for this period and the one before it, in one pass over both.
        rows(sql`
          with sale as (
            select o.id, o.total_amount, o.tax_amount, o.discount_amount, o.shipping_amount,
                   o.payment_method,
                   o.placed_at >= ${start}::timestamptz as in_range
            from orders o
            where ${IS_SALE}
              and o.placed_at >= ${prevStart}::timestamptz and o.placed_at < ${end}::timestamptz
          )
          select
            count(*) filter (where in_range) as orders,
            coalesce(sum(total_amount) filter (where in_range), 0) as gross,
            coalesce(sum(tax_amount) filter (where in_range), 0) as tax,
            coalesce(sum(discount_amount) filter (where in_range), 0) as discount,
            coalesce(sum(shipping_amount) filter (where in_range), 0) as shipping,
            count(*) filter (where in_range and payment_method = 'cod') as cod_orders,
            count(*) filter (where in_range and payment_method = 'prepaid') as prepaid_orders,
            (select coalesce(sum(oi.quantity), 0)
               from order_items oi join sale s on s.id = oi.order_id
              where s.in_range) as units,
            count(*) filter (where not in_range) as prev_orders,
            coalesce(sum(total_amount) filter (where not in_range), 0) as prev_gross
          from sale
        `),
        // Refunds made in each period, on orders that count as sales.
        rows(sql`
          select
            coalesce(sum(r.amount) filter (where r.created_at >= ${start}::timestamptz), 0) as refunded,
            coalesce(sum(r.amount) filter (where r.created_at < ${start}::timestamptz), 0) as prev_refunded
          from refunds r
          join orders o on o.id = r.order_id
          where r.status = 'processed'
            and r.created_at >= ${prevStart}::timestamptz and r.created_at < ${end}::timestamptz
            and ${IS_SALE}
        `),
        // Net sales and orders per IST day; the day list comes from integers, so no session
        // time zone is involved in building it.
        rows(sql`
          with days as (
            select ${range.from}::date + i as d from generate_series(0, ${range.days - 1}::int) as i
          ),
          s as (
            select (o.placed_at at time zone ${TZ})::date as d,
                   count(*) as orders, sum(o.total_amount) as gross
            from orders o
            where ${IS_SALE}
              and o.placed_at >= ${start}::timestamptz and o.placed_at < ${end}::timestamptz
            group by 1
          ),
          r as (
            select (r.created_at at time zone ${TZ})::date as d, sum(r.amount) as refunded
            from refunds r
            join orders o on o.id = r.order_id
            where r.status = 'processed'
              and r.created_at >= ${start}::timestamptz and r.created_at < ${end}::timestamptz
              and ${IS_SALE}
            group by 1
          )
          select to_char(days.d, 'YYYY-MM-DD') as date,
                 coalesce(s.orders, 0) as orders,
                 coalesce(s.gross, 0) - coalesce(r.refunded, 0) as net
          from days
          left join s on s.d = days.d
          left join r on r.d = days.d
          order by days.d
        `),
        // Best sellers by line value after the order discount. Refunds are recorded per order,
        // not per line, so they are not taken off here.
        rows(sql`
          select v.product_id as product_id, p.title as title,
                 sum(oi.quantity) as units,
                 sum(oi.total_amount - oi.discount_amount) as net
          from order_items oi
          join orders o on o.id = oi.order_id
          join variants v on v.id = oi.variant_id
          join products p on p.id = v.product_id
          where ${IS_SALE}
            and o.placed_at >= ${start}::timestamptz and o.placed_at < ${end}::timestamptz
          group by v.product_id, p.title
          order by net desc, units desc, p.title
          limit 10
        `),
        // Funnel: carts opened and checkouts started in the period. A checkout is counted once
        // per cart however many payment attempts it took; an order without a cart counts once.
        rows(sql`
          select
            (select count(*) from carts
              where created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz) as carts,
            (select count(distinct coalesce(cart_id, id)) from orders
              where created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz) as checkouts
        `),
        // Figures as of now, not limited to the range: work queues and stock.
        // Low and out follow docs/store-operations.md §1 on available stock summed across
        // locations, for active variants of products that are not archived.
        rows(sql`
          with per_variant as (
            select coalesce(v.low_stock_threshold, ${lowStockThreshold}::int) as threshold,
                   coalesce(sum(l.available), 0) as available
            from variants v
            join products p on p.id = v.product_id
            left join inventory_levels l on l.variant_id = v.id
            where v.is_active and p.status <> 'archived'
            group by v.id
          )
          select
            (select count(*) from orders o
              where o.status = 'open'
                and o.fulfillment_status in ('unfulfilled', 'partially_fulfilled')
                and o.placed_at is not null
                and o.payment_status in ('paid', 'cod_pending', 'partially_refunded')) as to_fulfil,
            (select count(*) from return_requests
              where status in ('requested', 'approved', 'pickup_scheduled', 'in_transit', 'received'))
              as returns_open,
            (select count(*) from prescriptions where status = 'pending') as prescriptions_pending,
            (select coalesce(sum(l.on_hand::bigint * v.cost_amount), 0)
               from inventory_levels l join variants v on v.id = l.variant_id
              where l.on_hand > 0 and v.cost_amount is not null) as stock_value,
            (select count(*) from per_variant where available > 0 and available <= threshold) as low_stock,
            (select count(*) from per_variant where available <= 0) as out_of_stock,
            (select count(*) from inventory_batches
              where quantity > 0 and expired_at is null
                and expiry_date >= ${today}::date
                and expiry_date <= ${today}::date + ${expiryWarningDays}::int) as expiring_soon,
            (select count(*) from inventory_batches
              where quantity > 0 and (expired_at is not null or expiry_date < ${today}::date)) as expired
        `),
      ]);

      // Appointments, only for a store that takes bookings (the website form or the WhatsApp menu).
      // Requests are dated by created_at; their status is the current one, so "what happened to
      // this period's requests" reads the same way whenever it is opened.
      const appointmentsOn = (await isFeatureEnabled('appointments')) || (await isFeatureEnabled('whatsapp_bot'));
      const [apptRows, heardRows, upcomingRows, apptNowRows, consultationRows] = appointmentsOn
        ? await Promise.all([
            // This period and the one before, by kind, source and current status; and how long the
            // period's requests waited for staff. The first audit_log row on an appointment is the
            // first thing a staff member did to it (admin PATCH: status, time, note or assignment).
            rows(sql`
              with a as (
                select id, kind, source, status, created_at,
                       created_at >= ${start}::timestamptz as in_range
                from appointments
                where created_at >= ${prevStart}::timestamptz and created_at < ${end}::timestamptz
              ),
              first_action as (
                select l.entity_id as id, min(l.created_at) as at
                from audit_log l
                join a on a.id = l.entity_id
                where l.entity = 'appointment' and a.in_range
                group by l.entity_id
              ),
              waits as (
                select extract(epoch from (f.at - a.created_at)) / 3600 as hours
                from first_action f join a on a.id = f.id
              )
              select
                count(*) filter (where in_range) as requests,
                count(*) filter (where not in_range) as prev_requests,
                count(*) filter (where in_range and kind = 'appointment') as kind_appointment,
                count(*) filter (where in_range and kind = 'enquiry') as kind_enquiry,
                count(*) filter (where in_range and kind = 'callback') as kind_callback,
                count(*) filter (where in_range and source = 'website') as source_website,
                count(*) filter (where in_range and source = 'chatbot') as source_chatbot,
                count(*) filter (where in_range and source = 'whatsapp') as source_whatsapp,
                count(*) filter (where in_range and status = 'new') as status_new,
                count(*) filter (where in_range and status = 'confirmed') as status_confirmed,
                count(*) filter (where in_range and status = 'completed') as status_completed,
                count(*) filter (where in_range and status = 'no_show') as status_no_show,
                count(*) filter (where in_range and status = 'cancelled') as status_cancelled,
                (select count(*) from waits) as actioned,
                (select count(*) from waits where hours <= 24) as within_24h,
                (select percentile_cont(0.5) within group (order by hours) from waits) as median_hours
              from a
            `),
            // "How did you hear about us", as answered with this period's requests.
            rows(sql`
              select heard_from as answer, count(*) as n
              from appointments
              where created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz
                and heard_from is not null and btrim(heard_from) <> ''
              group by heard_from
              order by n desc, heard_from
              limit 6
            `),
            // The coming week's confirmed visits by clinic, as of now (not limited to the range).
            rows(sql`
              select coalesce(btrim(location), '') as location, count(*) as n
              from appointments
              where status = 'confirmed'
                and confirmed_for >= now() and confirmed_for < now() + interval '7 days'
              group by 1
              order by n desc, 1
              limit 8
            `),
            // Work queue as of now: requests nobody has answered, and the coming week's total.
            rows(sql`
              select
                (select count(*) from appointments where status = 'new') as waiting,
                (select extract(epoch from (now() - min(created_at))) / 3600
                   from appointments where status = 'new') as oldest_hours,
                (select count(*) from appointments
                  where status = 'confirmed'
                    and confirmed_for >= now() and confirmed_for < now() + interval '7 days') as upcoming
            `),
            // consultation (client module, see CONSULTATION.md): how this period's consultation bookings
            // chose to pay, from the module's `answers._consultation.payment` state.
            rows(sql`
              select
                count(*) filter (where answers->'_consultation'->>'payment' = 'paid') as paid,
                count(*) filter (where answers->'_consultation'->>'payment' = 'unpaid') as pay_at_clinic,
                count(*) filter (where answers->'_consultation'->>'payment' in ('pending', 'offered')) as not_completed,
                count(*) filter (where answers->'_consultation'->>'payment' = 'refunded') as refunded
              from appointments
              where created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz
                and answers->'_consultation' is not null
            `),
          ])
        : [[], [], [], [], []];

      const s = salesRows[0] ?? {};
      const r = refundRows[0] ?? {};
      const f = funnelRows[0] ?? {};
      const k = snapshotRows[0] ?? {};
      const a = apptRows[0] ?? {};
      const an = apptNowRows[0] ?? {};
      const ac = consultationRows[0] ?? {}; // consultation (client module, see CONSULTATION.md)

      const orders = toNumber(s.orders);
      const grossAmount = toNumber(s.gross);
      const refundedAmount = toNumber(r.refunded);
      const prevOrders = toNumber(s.prev_orders);
      const prevGross = toNumber(s.prev_gross);

      return {
        range: { from: range.from, to: range.to },
        sales: {
          grossAmount,
          refundedAmount,
          netAmount: grossAmount - refundedAmount,
          orders,
          units: toNumber(s.units),
          aovAmount: averageOrderValue(grossAmount, orders),
          taxAmount: toNumber(s.tax),
          discountAmount: toNumber(s.discount),
          shippingAmount: toNumber(s.shipping),
          codOrders: toNumber(s.cod_orders),
          prepaidOrders: toNumber(s.prepaid_orders),
        },
        previous: {
          netAmount: prevGross - toNumber(r.prev_refunded),
          orders: prevOrders,
          aovAmount: averageOrderValue(prevGross, prevOrders),
        },
        // generate_series already returns every day; zero-filling against the same day list
        // guards the contract (every day, in order) whatever the database hands back.
        daily: zeroFillDaily(
          listDays(range.from, range.to),
          dailyRows.map((d) => ({ date: String(d.date), netAmount: toNumber(d.net), orders: toNumber(d.orders) })),
        ),
        topProducts: topRows.map((p) => ({
          productId: String(p.product_id),
          title: String(p.title),
          units: toNumber(p.units),
          netAmount: toNumber(p.net),
        })),
        funnel: {
          cartsCreated: toNumber(f.carts),
          checkoutsStarted: toNumber(f.checkouts),
          ordersPaid: orders,
        },
        operations: {
          toFulfil: toNumber(k.to_fulfil),
          returnsOpen: toNumber(k.returns_open),
          prescriptionsPending: toNumber(k.prescriptions_pending),
        },
        stock: {
          valueAmount: toNumber(k.stock_value),
          lowStock: toNumber(k.low_stock),
          outOfStock: toNumber(k.out_of_stock),
          expiringSoon: toNumber(k.expiring_soon),
          expired: toNumber(k.expired),
        },
        appointments: appointmentsOn
          ? {
              requests: toNumber(a.requests),
              previousRequests: toNumber(a.prev_requests),
              byKind: {
                appointment: toNumber(a.kind_appointment),
                enquiry: toNumber(a.kind_enquiry),
                callback: toNumber(a.kind_callback),
              },
              bySource: {
                website: toNumber(a.source_website),
                chatbot: toNumber(a.source_chatbot),
                whatsapp: toNumber(a.source_whatsapp),
              },
              outcomes: {
                new: toNumber(a.status_new),
                confirmed: toNumber(a.status_confirmed),
                completed: toNumber(a.status_completed),
                noShow: toNumber(a.status_no_show),
                cancelled: toNumber(a.status_cancelled),
              },
              response: {
                actioned: toNumber(a.actioned),
                within24h: toNumber(a.within_24h),
                medianHours: nullableHours(a.median_hours),
              },
              heardFrom: heardRows.map((h) => ({ answer: String(h.answer), count: toNumber(h.n) })),
              waiting: { count: toNumber(an.waiting), oldestHours: nullableHours(an.oldest_hours) },
              upcoming: {
                total: toNumber(an.upcoming),
                byLocation: upcomingRows.map((u) => ({ location: String(u.location), count: toNumber(u.n) })),
              },
              // consultation (client module, see CONSULTATION.md)
              consultation: {
                paid: toNumber(ac.paid),
                payAtClinic: toNumber(ac.pay_at_clinic),
                notCompleted: toNumber(ac.not_completed),
                refunded: toNumber(ac.refunded),
              },
            }
          : null,
      };
    },
  );
}
