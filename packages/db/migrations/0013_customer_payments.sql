CREATE TABLE "customer_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"paid_on" date NOT NULL,
	"method" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"reference" text,
	"notes" text,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_by_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	CONSTRAINT "customer_payments_amount_positive" CHECK ("customer_payments"."amount" > 0),
	CONSTRAINT "customer_payments_cancel_fields" CHECK (("customer_payments"."cancelled_at" IS NULL) = ("customer_payments"."cancel_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "total" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "delivered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_order_id_service_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_payments_workshop_id_order_id_index" ON "customer_payments" USING btree ("workshop_id","order_id");--> statement-breakpoint
CREATE INDEX "customer_payments_workshop_id_paid_on_index" ON "customer_payments" USING btree ("workshop_id","paid_on");--> statement-breakpoint
-- Total de las órdenes existentes, con las mismas reglas que `computeTotals`
-- (packages/shared/src/quotes.ts): importe por partida redondeado al centavo,
-- descuento por partida, descuento global (% o monto, sin pasar de la base) e IVA 16%.
WITH nets AS (
	SELECT order_id, sum(amount - round(amount * discount_percent / 100, 2)) AS after_items
	FROM (SELECT order_id, round(quantity * unit_price, 2) AS amount, discount_percent FROM order_items) i
	GROUP BY order_id
), taxable AS (
	SELECT o.id,
		coalesce(n.after_items, 0) - CASE o.discount_type
			WHEN 'percent' THEN round(coalesce(n.after_items, 0) * o.discount_value / 100, 2)
			WHEN 'amount' THEN least(o.discount_value, coalesce(n.after_items, 0))
			ELSE 0
		END AS base
	FROM service_orders o LEFT JOIN nets n ON n.order_id = o.id
)
UPDATE service_orders o SET total = t.base + round(t.base * 16 / 100, 2) FROM taxable t WHERE t.id = o.id;
--> statement-breakpoint
-- Fecha de entrega de las órdenes entregadas: el último cambio a entregada en la bitácora.
UPDATE service_orders o SET delivered_at = coalesce(
	(SELECT max(a.created_at) FROM audit_log a
		WHERE a.entity_type = 'service_order' AND a.entity_id = o.id
			AND a.action = 'status_changed' AND a.data->>'to' = 'delivered'),
	o.updated_at)
WHERE o.status = 'delivered';
