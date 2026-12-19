CREATE TABLE "consultation_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"appointment_id" uuid NOT NULL,
	"provider_order_id" text NOT NULL,
	"provider_payment_id" text,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"token_hash" text NOT NULL,
	"captured_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultation_payments_provider_order_id_unique" UNIQUE("provider_order_id"),
	CONSTRAINT "consultation_payments_status_check" CHECK ("consultation_payments"."status" IN ('created', 'captured', 'failed', 'refunded'))
);
--> statement-breakpoint
-- appointment_id -> appointments(id): in SQL only, because schema-consultation.ts cannot import `appointments` without a circular import.
ALTER TABLE "consultation_payments" ADD CONSTRAINT "consultation_payments_appointment_id_appointments_id_fk" FOREIGN KEY ("appointment_id") REFERENCES "public"."appointments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultation_payments_appointment_idx" ON "consultation_payments" USING btree ("appointment_id");--> statement-breakpoint
CREATE INDEX "consultation_payments_provider_payment_idx" ON "consultation_payments" USING btree ("provider_payment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "consultation_payments_one_captured" ON "consultation_payments" USING btree ("appointment_id") WHERE "consultation_payments"."status" = 'captured';--> statement-breakpoint
-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('consultation_payments', false) ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
-- Fees in integer paise; the API reads them on the server. Admin edits are never overwritten.
INSERT INTO "settings" ("key", "value") VALUES ('consultation', '{"clinicFee": 50000, "onlineFee": 40000}'::jsonb) ON CONFLICT ("key") DO NOTHING;
