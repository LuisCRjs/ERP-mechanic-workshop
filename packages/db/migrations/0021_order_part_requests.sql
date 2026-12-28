CREATE TABLE "order_part_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"order_item_id" uuid,
	"part_id" uuid NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"status" text NOT NULL,
	"method" text,
	"supplier_id" uuid,
	"promised_on" date,
	"arrived_at" timestamp with time zone,
	"receipt_id" uuid,
	"captured_at" timestamp with time zone,
	"unit_cost" numeric(12, 4),
	"price_review" text,
	"note" text,
	"resolution" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "unit_cost" numeric(12, 4);--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "order_part_requests" ADD CONSTRAINT "order_part_requests_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_part_requests" ADD CONSTRAINT "order_part_requests_order_id_service_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_part_requests" ADD CONSTRAINT "order_part_requests_order_item_id_order_items_id_fk" FOREIGN KEY ("order_item_id") REFERENCES "public"."order_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_part_requests" ADD CONSTRAINT "order_part_requests_part_id_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."parts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "order_part_requests" ADD CONSTRAINT "order_part_requests_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "order_part_requests_workshop_id_status_index" ON "order_part_requests" USING btree ("workshop_id","status");--> statement-breakpoint
CREATE INDEX "order_part_requests_order_id_index" ON "order_part_requests" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "order_part_requests_workshop_id_part_id_index" ON "order_part_requests" USING btree ("workshop_id","part_id");--> statement-breakpoint
CREATE INDEX "order_part_requests_receipt_id_index" ON "order_part_requests" USING btree ("receipt_id");--> statement-breakpoint
-- Órdenes ya aprobadas: entran al reparto de existencias en el orden en que llegaron a su estado.
UPDATE "service_orders" SET "approved_at" = "status_changed_at" WHERE "status" IN ('approved', 'in_progress');
