ALTER TABLE "order_items" ADD COLUMN "stock_short_qty" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "prescription_id" uuid;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_prescription_id_prescriptions_id_fk" FOREIGN KEY ("prescription_id") REFERENCES "public"."prescriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "orders_prescription_idx" ON "orders" USING btree ("prescription_id");--> statement-breakpoint
-- Backfill: each order's own prescription, from the prescription that still points at it.
UPDATE "orders" SET "prescription_id" = p."id" FROM "prescriptions" p WHERE p."order_id" = "orders"."id";--> statement-breakpoint
-- Backfill: units a late payment could not reserve again, from the 'stock_shortfall' events already written.
UPDATE "order_items" AS oi SET "stock_short_qty" = s.short
FROM (
  SELECT (l->>'orderItemId')::uuid AS order_item_id, sum((l->>'short')::int)::int AS short
  FROM "order_events" e
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN jsonb_typeof(e."data"->'lines') = 'array' THEN e."data"->'lines' ELSE '[]'::jsonb END
  ) AS l
  WHERE e."type" = 'stock_shortfall'
  GROUP BY 1
) AS s
WHERE oi."id" = s.order_item_id;
