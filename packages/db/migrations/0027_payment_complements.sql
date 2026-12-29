CREATE TABLE "payment_complement_sequences" (
	"workshop_id" uuid PRIMARY KEY NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payment_complements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"invoice_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"status" text NOT NULL,
	"paid_on" date NOT NULL,
	"payment_form" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"installment" integer NOT NULL,
	"previous_balance" numeric(12, 2) NOT NULL,
	"provider_id" text,
	"test" boolean DEFAULT false NOT NULL,
	"uuid" text,
	"xml" text,
	"error" text,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"stamped_at" timestamp with time zone,
	"created_by_id" uuid NOT NULL,
	"cancel_motive" text,
	"cancelled_by_id" uuid,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_complements_amount" CHECK ("payment_complements"."amount" > 0 AND "payment_complements"."amount" <= "payment_complements"."previous_balance"),
	CONSTRAINT "payment_complements_stamped" CHECK ("payment_complements"."status" NOT IN ('valid', 'cancel_pending', 'cancelled') OR ("payment_complements"."uuid" IS NOT NULL AND "payment_complements"."stamped_at" IS NOT NULL))
);
--> statement-breakpoint
ALTER TABLE "payment_complement_sequences" ADD CONSTRAINT "payment_complement_sequences_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_order_id_service_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."service_orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_payment_id_customer_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."customer_payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_complements" ADD CONSTRAINT "payment_complements_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payment_complements_workshop_id_number_unique" ON "payment_complements" USING btree ("workshop_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_complements_payment_id_active_unique" ON "payment_complements" USING btree ("payment_id") WHERE "payment_complements"."status" <> 'cancelled';--> statement-breakpoint
CREATE UNIQUE INDEX "payment_complements_invoice_id_installment_unique" ON "payment_complements" USING btree ("invoice_id","installment") WHERE "payment_complements"."status" IN ('pending', 'valid', 'cancel_pending');--> statement-breakpoint
CREATE INDEX "payment_complements_workshop_id_order_id_index" ON "payment_complements" USING btree ("workshop_id","order_id");--> statement-breakpoint
CREATE INDEX "payment_complements_workshop_id_stamped_at_index" ON "payment_complements" USING btree ("workshop_id","stamped_at");