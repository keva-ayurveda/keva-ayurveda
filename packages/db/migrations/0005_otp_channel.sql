CREATE TABLE "otp_channel" (
	"phone" text PRIMARY KEY NOT NULL,
	"last_message_id" text,
	"preferred" text,
	"reason" text,
	"preferred_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "otp_channel_last_message_idx" ON "otp_channel" USING btree ("last_message_id");--> statement-breakpoint
-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('whatsapp_login', false) ON CONFLICT ("key") DO NOTHING;
