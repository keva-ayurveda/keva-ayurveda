-- Yoga becomes a selling-only module: Keva sells and takes payment, Aureva Yoga delivers (see YOGA.md).
-- Order: add columns, move data into them, then drop what nothing references any more.

ALTER TABLE "yoga_courses" ADD COLUMN "price" integer;
--> statement-breakpoint
ALTER TABLE "yoga_courses" ADD COLUMN "aureva_course_id" text;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "patient_name" text;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "patient_email" text;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "patient_phone" text;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_status" text DEFAULT 'none' NOT NULL;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_course_status" text;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_new_user" boolean;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_attempts" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_last_attempt_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_next_attempt_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_enrolled_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "yoga_enrolments" ADD COLUMN "aureva_error" text;
--> statement-breakpoint
CREATE INDEX "yoga_enrolments_aureva_due_idx" ON "yoga_enrolments" USING btree ("aureva_status","aureva_next_attempt_at");
--> statement-breakpoint
-- Data: the course price is the lowest active price option (null when a course has none).
UPDATE yoga_courses c SET price = (SELECT min(o.amount) FROM yoga_price_options o WHERE o.course_id = c.id AND o.is_active);
--> statement-breakpoint
-- Data: Aureva course IDs are our slugs with hyphens turned to underscores. Yoga for Asthma is not on Aureva's list.
UPDATE yoga_courses SET aureva_course_id = replace(slug, '-', '_') WHERE slug <> 'yoga-asthma';
--> statement-breakpoint
-- Data: live and coming-soon status from Aureva's list of 16 Dec 2026 (17 live). A hidden course stays hidden.
UPDATE yoga_courses SET status = 'live' WHERE status <> 'hidden' AND slug IN ('meru-dhanda', 'yathaparu', 'moola-bandha', 'trimester-2', 'trimester-3', 'post-natal', 'incontinence', 'agnyaashayam', 'svasthya', 'insomnia', 'pranayama-short', 'detox-yoga', 'fibromyalgia', 'shvaasa', 'general-health', 'varicose-veins', 'pain-in-feet');
--> statement-breakpoint
-- Data: the 37 coming-soon courses.
UPDATE yoga_courses SET status = 'coming_soon' WHERE status <> 'hidden' AND slug IN ('arthritis-care', 'trimester-1', 'pcos-yoga', 'pmos-yoga', 'menstrual-health', 'infertility-yoga', 'pregnancy-back-pain', 'pregnancy-pelvic-pain', 'pregnancy-gdm', 'pregnancy-placenta-previa', 'pregnancy-preeclampsia', 'pregnancy-breech', 'menopause-yoga', 'destress-yoga', 'htn-yoga', 'ibs-yoga', 'digestive-health', 'diabetes-yoga', 'cholesterol-yoga', 'parkinsons-yoga', 'paralysis-yoga', 'sciatica-yoga', 'yoddha-gym', 'yoddha-cricket', 'yoddha-running', 'yoddha-badminton', 'post-hysterectomy', 'post-mastectomy', 'post-knee-replacement', 'post-hip-replacement', 'post-acl-repair', 'post-hernia', 'post-bmt', 'post-cholecystectomy', 'post-whipples', 'seniors-yoga', 'chair-yoga');
--> statement-breakpoint
UPDATE yoga_courses SET status = 'hidden' WHERE slug = 'yoga-asthma';
--> statement-breakpoint
-- Data: any course still without a price gets the catalogue price (this covers courses that become live now and coming-soon ones).
UPDATE yoga_courses SET price = 249900 WHERE price IS NULL AND slug IN ('trimester-2', 'trimester-3', 'trimester-1', 'pregnancy-back-pain', 'pregnancy-pelvic-pain', 'pregnancy-gdm', 'pregnancy-placenta-previa', 'pregnancy-preeclampsia', 'pregnancy-breech');
--> statement-breakpoint
UPDATE yoga_courses SET price = 199900 WHERE price IS NULL AND slug <> 'yoga-asthma';
--> statement-breakpoint
-- Drops: payments first (they referenced price options), then child tables before parents.
ALTER TABLE "yoga_payments" DROP CONSTRAINT "yoga_payments_price_option_id_yoga_price_options_id_fk";
--> statement-breakpoint
ALTER TABLE "yoga_payments" DROP COLUMN "price_option_id";
--> statement-breakpoint
ALTER TABLE "yoga_payments" DROP COLUMN "access_days";
--> statement-breakpoint
DROP TABLE "yoga_challenge_checkins" CASCADE;
--> statement-breakpoint
DROP TABLE "yoga_challenge_runs" CASCADE;
--> statement-breakpoint
DROP TABLE "yoga_lesson_progress" CASCADE;
--> statement-breakpoint
DROP TABLE "yoga_lessons" CASCADE;
--> statement-breakpoint
DROP TABLE "yoga_price_options" CASCADE;
--> statement-breakpoint
-- The old admin-editable yoga settings row has no reader now.
DELETE FROM settings WHERE key = 'yoga';
