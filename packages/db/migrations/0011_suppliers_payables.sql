CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"name" text NOT NULL,
	"legal_name" text,
	"rfc" text,
	"phone" text,
	"email" text,
	"contact_name" text,
	"credit_days" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"is_counter" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "part_suppliers" (
	"workshop_id" uuid NOT NULL,
	"part_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_code" text,
	"preferred" boolean DEFAULT false NOT NULL,
	"last_cost" numeric(12, 4),
	"last_received_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_suppliers_part_id_supplier_id_pk" PRIMARY KEY("part_id","supplier_id")
);
--> statement-breakpoint
CREATE TABLE "supplier_payment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"receipt_id" uuid NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	CONSTRAINT "supplier_payment_allocations_amount_positive" CHECK ("supplier_payment_allocations"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "supplier_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"paid_on" date NOT NULL,
	"method" text NOT NULL,
	"reference" text,
	"notes" text,
	"amount" numeric(12, 2) NOT NULL,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_by_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	CONSTRAINT "supplier_payments_amount_positive" CHECK ("supplier_payments"."amount" > 0),
	CONSTRAINT "supplier_payments_cancel_fields" CHECK (("supplier_payments"."cancelled_at" IS NULL) = ("supplier_payments"."cancel_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD COLUMN "supplier_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD COLUMN "payment_terms" text DEFAULT 'cash' NOT NULL;--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD COLUMN "due_on" date;--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD COLUMN "invoice_total" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_suppliers" ADD CONSTRAINT "part_suppliers_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_suppliers" ADD CONSTRAINT "part_suppliers_part_id_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."parts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_suppliers" ADD CONSTRAINT "part_suppliers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_payment_id_supplier_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."supplier_payments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_receipt_id_stock_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."stock_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_workshop_id_name_unique" ON "suppliers" USING btree ("workshop_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_workshop_id_rfc_unique" ON "suppliers" USING btree ("workshop_id","rfc") WHERE "suppliers"."rfc" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "suppliers_workshop_id_counter_unique" ON "suppliers" USING btree ("workshop_id") WHERE "suppliers"."is_counter";--> statement-breakpoint
CREATE INDEX "suppliers_workshop_id_active_index" ON "suppliers" USING btree ("workshop_id","active");--> statement-breakpoint
CREATE INDEX "part_suppliers_workshop_id_supplier_id_index" ON "part_suppliers" USING btree ("workshop_id","supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "part_suppliers_preferred_unique" ON "part_suppliers" USING btree ("part_id") WHERE "part_suppliers"."preferred";--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_payment_allocations_payment_id_receipt_id_index" ON "supplier_payment_allocations" USING btree ("payment_id","receipt_id");--> statement-breakpoint
CREATE INDEX "supplier_payment_allocations_receipt_id_index" ON "supplier_payment_allocations" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "supplier_payments_workshop_id_supplier_id_paid_on_index" ON "supplier_payments" USING btree ("workshop_id","supplier_id","paid_on");--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD CONSTRAINT "stock_receipts_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_receipts_workshop_id_supplier_id_index" ON "stock_receipts" USING btree ("workshop_id","supplier_id");--> statement-breakpoint
-- Proveedor "Mostrador" por taller y los proveedores escritos a mano en las entradas (sin repetir por mayúsculas).
INSERT INTO "suppliers" ("workshop_id", "name", "is_counter") SELECT "id", 'Mostrador', true FROM "workshops";--> statement-breakpoint
INSERT INTO "suppliers" ("workshop_id", "name")
  SELECT DISTINCT ON ("workshop_id", lower(btrim("supplier_name"))) "workshop_id", btrim("supplier_name")
  FROM "stock_receipts"
  WHERE btrim(coalesce("supplier_name", '')) <> '' AND lower(btrim("supplier_name")) <> 'mostrador'
  ORDER BY "workshop_id", lower(btrim("supplier_name")), "created_at";--> statement-breakpoint
UPDATE "stock_receipts" r SET "supplier_id" = s."id" FROM "suppliers" s
  WHERE s."workshop_id" = r."workshop_id"
    AND lower(s."name") = lower(coalesce(nullif(btrim(r."supplier_name"), ''), 'Mostrador'));--> statement-breakpoint
ALTER TABLE "stock_receipts" ALTER COLUMN "supplier_id" SET NOT NULL;--> statement-breakpoint
-- Último costo por proveedor, de las entradas aplicadas.
INSERT INTO "part_suppliers" ("workshop_id", "part_id", "supplier_id", "last_cost", "last_received_on")
  SELECT DISTINCT ON (l."part_id", r."supplier_id") r."workshop_id", l."part_id", r."supplier_id", l."unit_cost", r."received_on"
  FROM "stock_receipt_lines" l JOIN "stock_receipts" r ON r."id" = l."receipt_id"
  WHERE r."status" = 'applied'
  ORDER BY l."part_id", r."supplier_id", r."received_on" DESC, r."number" DESC, l."position" DESC;--> statement-breakpoint
ALTER TABLE "stock_receipts" DROP COLUMN "supplier_name";--> statement-breakpoint
ALTER TABLE "stock_receipts" ADD CONSTRAINT "stock_receipts_due_on" CHECK (("stock_receipts"."payment_terms" = 'credit') = ("stock_receipts"."due_on" IS NOT NULL));