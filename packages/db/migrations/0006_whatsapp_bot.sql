CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"name" text,
	"phone" text,
	"email" text,
	"wa_user_id" text,
	"preferred_date" date,
	"location" text,
	"topic" text,
	"heard_from" text,
	"answers" jsonb,
	"confirmed_for" timestamp with time zone,
	"assigned_to" uuid,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wa_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"seq" integer NOT NULL,
	"body" jsonb NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"message_id" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wa_outbox_message_id_unique" UNIQUE("message_id")
);
--> statement-breakpoint
CREATE TABLE "wa_sessions" (
	"user_id" text PRIMARY KEY NOT NULL,
	"user_id_kind" text DEFAULT 'bsuid' NOT NULL,
	"phone" text,
	"name" text,
	"node" text,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"mode" text DEFAULT 'bot' NOT NULL,
	"human_until" timestamp with time zone,
	"last_inbound_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_assigned_to_staff_members_user_id_fk" FOREIGN KEY ("assigned_to") REFERENCES "public"."staff_members"("user_id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_status_date_idx" ON "appointments" USING btree ("status","preferred_date");--> statement-breakpoint
CREATE INDEX "wa_outbox_user_status_seq_idx" ON "wa_outbox" USING btree ("user_id","status","seq");--> statement-breakpoint
CREATE INDEX "wa_outbox_queued_idx" ON "wa_outbox" USING btree ("user_id","seq") WHERE status = 'queued';--> statement-breakpoint
CREATE INDEX "webhook_events_received_idx" ON "webhook_events" USING btree ("created_at") WHERE status = 'received';--> statement-breakpoint
-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('whatsapp_bot', false) ON CONFLICT ("key") DO NOTHING;
