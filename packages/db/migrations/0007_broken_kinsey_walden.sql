ALTER TABLE "pages" ADD COLUMN "type" text DEFAULT 'page' NOT NULL;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "excerpt" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "cover_image" text;--> statement-breakpoint
ALTER TABLE "pages" ADD COLUMN "published_at" timestamp with time zone;