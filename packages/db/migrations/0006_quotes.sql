CREATE TABLE "order_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"labor_mode" text,
	"description" text NOT NULL,
	"quantity" numeric(10, 2) NOT NULL,
	"unit_price" numeric(12, 2) NOT NULL,
	"discount_percent" numeric(5, 2) DEFAULT '0' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "rfc" text;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "labor_rate" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "quote_validity_days" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "quote_terms" text;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "logo" "bytea";--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "logo_mime_type" text;--> statement-breakpoint
ALTER TABLE "workshops" ADD COLUMN "logo_updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "discount_type" text;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "discount_value" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_service_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_items_workshop_id_order_id_position_index" ON "order_items" USING btree ("workshop_id","order_id","position");