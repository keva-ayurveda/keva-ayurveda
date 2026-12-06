CREATE TYPE "public"."consultation_enquiry_type" AS ENUM('consultation', 'treatment', 'general_enquiry');--> statement-breakpoint
CREATE TYPE "public"."consultation_status" AS ENUM('new', 'contacted', 'booked', 'closed');--> statement-breakpoint
CREATE TABLE "consultations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"enquiry_type" "consultation_enquiry_type" NOT NULL,
	"branch" text NOT NULL,
	"preferred_date" date NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"email" text,
	"source" text DEFAULT 'chatbot' NOT NULL,
	"page_path" text,
	"consent_at" timestamp with time zone NOT NULL,
	"status" "consultation_status" DEFAULT 'new' NOT NULL,
	"staff_note" text,
	"handled_by" uuid,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "consultations_reference_unique" UNIQUE("reference")
);
--> statement-breakpoint
CREATE INDEX "consultations_created_at_idx" ON "consultations" USING btree ("created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "consultations_status_idx" ON "consultations" USING btree ("status");--> statement-breakpoint
CREATE INDEX "consultations_phone_idx" ON "consultations" USING btree ("phone");