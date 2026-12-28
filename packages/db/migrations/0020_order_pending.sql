ALTER TABLE "service_orders" ADD COLUMN "status_changed_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "quote_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "taken_by_id" uuid;--> statement-breakpoint
ALTER TABLE "service_orders" ADD CONSTRAINT "service_orders_taken_by_id_users_id_fk" FOREIGN KEY ("taken_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Órdenes que ya existían: lo más cercano a cuándo cambiaron de estado.
UPDATE "service_orders" SET "status_changed_at" = "updated_at";
