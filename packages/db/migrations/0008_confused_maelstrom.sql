CREATE TABLE "admin_notification_reads" (
	"staff_id" uuid NOT NULL,
	"key" text NOT NULL,
	"read_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_notification_reads_staff_id_key_pk" PRIMARY KEY("staff_id","key")
);
--> statement-breakpoint
ALTER TABLE "staff_members" ADD COLUMN "notifications_seen_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "admin_notification_reads" ADD CONSTRAINT "admin_notification_reads_staff_id_staff_members_user_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff_members"("user_id") ON DELETE cascade ON UPDATE no action;