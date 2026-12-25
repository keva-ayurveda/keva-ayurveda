CREATE TABLE "consent_wordings" (
	"version" text PRIMARY KEY NOT NULL,
	"contact_text" text NOT NULL,
	"updates_text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"phone" text NOT NULL,
	"user_id" uuid,
	"source" text NOT NULL,
	"contact" boolean,
	"updates" boolean,
	"wording_version" text,
	"user_agent" text,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consents_code_unique" UNIQUE("code"),
	CONSTRAINT "consents_source_check" CHECK ("consents"."source" IN ('enquiry_form', 'consultation_form', 'checkout', 'whatsapp_stop', 'whatsapp_start'))
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "consent_code" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "consent_code" text;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_wording_version_consent_wordings_version_fk" FOREIGN KEY ("wording_version") REFERENCES "public"."consent_wordings"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consents_phone_created_idx" ON "consents" USING btree ("phone","created_at");--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_consent_code_consents_code_fk" FOREIGN KEY ("consent_code") REFERENCES "public"."consents"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_consent_code_consents_code_fk" FOREIGN KEY ("consent_code") REFERENCES "public"."consents"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- consent (Keva-owned, see CONSENT.md): the first wording of the two tick boxes. Never edit a version; add one.
INSERT INTO "consent_wordings" ("version", "contact_text", "updates_text") VALUES (
	'2026-12-24',
	'I authorize Keva Ayurveda representative to contact me. I understand that this will override the DND status on my mobile number.',
	'Send me booking and payment confirmations to this number. You can stop them at any time.'
) ON CONFLICT ("version") DO NOTHING;
