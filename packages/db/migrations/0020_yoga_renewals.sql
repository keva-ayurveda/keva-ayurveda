-- yoga (client module, see YOGA.md), 28 Dec 2026: monthly access and renewals (months and Aureva send time per
-- payment; Aureva login-email and removal results per enrolment), the enrol form's WhatsApp confirmations box
-- (a new consent source, yoga_enrol), and the record of expiry reminders sent. All additive; no data changes.
ALTER TABLE "consents" DROP CONSTRAINT "consents_source_check";--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_email_sent" boolean;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_removal" text;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "whatsapp_updates" boolean;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "consent_code" text;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "notices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "yoga_payments" ADD COLUMN "months" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "yoga_payments" ADD COLUMN "aureva_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD CONSTRAINT "yoga_enrolments_consent_code_consents_code_fk" FOREIGN KEY ("consent_code") REFERENCES "public"."consents"("code") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_source_check" CHECK ("consents"."source" IN ('enquiry_form', 'consultation_form', 'checkout', 'whatsapp_stop', 'whatsapp_start', 'yoga_enrol'));