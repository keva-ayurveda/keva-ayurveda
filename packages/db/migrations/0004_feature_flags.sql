CREATE TABLE "feature_flags" (
	"key" text PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid
);
--> statement-breakpoint
-- Declared flags start off (opt-in). The row makes the switch visible in the table and the admin.
INSERT INTO "feature_flags" ("key", "enabled") VALUES ('cod', false) ON CONFLICT ("key") DO NOTHING;
