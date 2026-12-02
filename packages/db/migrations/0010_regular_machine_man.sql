CREATE TYPE "public"."design_asset_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."print_placement" AS ENUM('front', 'back');--> statement-breakpoint
CREATE TABLE "design_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"storage_path" text NOT NULL,
	"original_filename" text,
	"size_bytes" integer NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"status" "design_asset_status" DEFAULT 'pending' NOT NULL,
	"rights_confirmed_at" timestamp with time zone NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "cart_items" DROP CONSTRAINT "cart_items_cart_id_variant_id_unique";--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "design_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "cart_items" ADD COLUMN "placement" "print_placement";--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "design_asset_id" uuid;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "placement" "print_placement";--> statement-breakpoint
ALTER TABLE "products" ADD COLUMN "custom_print_eligible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "design_assets_pending_idx" ON "design_assets" USING btree ("created_at") WHERE "design_assets"."status" = 'pending';--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_design_asset_id_design_assets_id_fk" FOREIGN KEY ("design_asset_id") REFERENCES "public"."design_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_design_asset_id_design_assets_id_fk" FOREIGN KEY ("design_asset_id") REFERENCES "public"."design_assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_variant_id_design_asset_id_placement_unique" UNIQUE NULLS NOT DISTINCT("cart_id","variant_id","design_asset_id","placement");