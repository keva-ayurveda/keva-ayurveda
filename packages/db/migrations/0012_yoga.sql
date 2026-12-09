CREATE TABLE "yoga_categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_categories_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "yoga_challenge_checkins" (
	"run_id" uuid NOT NULL,
	"day_number" integer NOT NULL,
	"mood" integer NOT NULL,
	"energy" integer NOT NULL,
	"water_glasses" integer NOT NULL,
	"sleep_hours" numeric(4, 1) NOT NULL,
	"diet_note" text,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_challenge_checkins_run_id_day_number_pk" PRIMARY KEY("run_id","day_number")
);
--> statement-breakpoint
CREATE TABLE "yoga_challenge_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"level" text NOT NULL,
	-- quiz_answers is unused: quiz answers are not stored (the API never writes it).
	"quiz_answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"started_on" date NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "yoga_courses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"subtitle" text,
	"description" text,
	"keywords" text,
	"length_days" integer,
	"category_id" uuid NOT NULL,
	"status" text DEFAULT 'live' NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_courses_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "yoga_enrolments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"ended_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_enrolments_customer_course_uq" UNIQUE("customer_id","course_id")
);
--> statement-breakpoint
CREATE TABLE "yoga_lesson_progress" (
	"enrolment_id" uuid NOT NULL,
	"day_number" integer NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_lesson_progress_enrolment_id_day_number_pk" PRIMARY KEY("enrolment_id","day_number")
);
--> statement-breakpoint
CREATE TABLE "yoga_lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"day_number" integer NOT NULL,
	"title" text,
	"video_provider" text,
	"video_ref" text,
	"status" text DEFAULT 'coming_soon' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_lessons_course_day_uq" UNIQUE("course_id","day_number")
);
--> statement-breakpoint
CREATE TABLE "yoga_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrolment_id" uuid NOT NULL,
	"price_option_id" uuid NOT NULL,
	"provider" text DEFAULT 'razorpay' NOT NULL,
	"provider_order_id" text NOT NULL,
	"provider_payment_id" text,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"access_days" integer NOT NULL,
	"status" text DEFAULT 'created' NOT NULL,
	"captured_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "yoga_payments_provider_order_id_unique" UNIQUE("provider_order_id")
);
--> statement-breakpoint
CREATE TABLE "yoga_price_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"label" text NOT NULL,
	"amount" integer NOT NULL,
	"access_days" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "yoga_challenge_checkins" ADD CONSTRAINT "yoga_challenge_checkins_run_id_yoga_challenge_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."yoga_challenge_runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_courses" ADD CONSTRAINT "yoga_courses_category_id_yoga_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."yoga_categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD CONSTRAINT "yoga_enrolments_course_id_yoga_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."yoga_courses"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_lesson_progress" ADD CONSTRAINT "yoga_lesson_progress_enrolment_id_yoga_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."yoga_enrolments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_lessons" ADD CONSTRAINT "yoga_lessons_course_id_yoga_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."yoga_courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_payments" ADD CONSTRAINT "yoga_payments_enrolment_id_yoga_enrolments_id_fk" FOREIGN KEY ("enrolment_id") REFERENCES "public"."yoga_enrolments"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_payments" ADD CONSTRAINT "yoga_payments_price_option_id_yoga_price_options_id_fk" FOREIGN KEY ("price_option_id") REFERENCES "public"."yoga_price_options"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "yoga_price_options" ADD CONSTRAINT "yoga_price_options_course_id_yoga_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."yoga_courses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "yoga_challenge_runs_customer_idx" ON "yoga_challenge_runs" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "yoga_challenge_runs_one_open_uq" ON "yoga_challenge_runs" USING btree ("customer_id") WHERE ended_at is null;--> statement-breakpoint
CREATE INDEX "yoga_courses_category_position_idx" ON "yoga_courses" USING btree ("category_id","position");--> statement-breakpoint
CREATE INDEX "yoga_enrolments_customer_idx" ON "yoga_enrolments" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "yoga_payments_enrolment_idx" ON "yoga_payments" USING btree ("enrolment_id");
--> statement-breakpoint
-- customer_id -> profiles(id): in SQL only, because schema-yoga.ts cannot import `profiles` without a circular import.
ALTER TABLE "yoga_enrolments" ADD CONSTRAINT "yoga_enrolments_customer_id_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "yoga_challenge_runs" ADD CONSTRAINT "yoga_challenge_runs_customer_id_profiles_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- Declared flags start off (opt-in). The rows make the switches visible in the table.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('yoga_courses', false), ('yoga_payments', false) ON CONFLICT ("key") DO NOTHING;
