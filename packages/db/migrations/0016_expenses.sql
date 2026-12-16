CREATE TABLE "expense_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"expense_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	CONSTRAINT "expense_lines_amount_not_negative" CHECK ("expense_lines"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "expense_sequences" (
	"workshop_id" uuid PRIMARY KEY NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"supplier_id" uuid NOT NULL,
	"spent_on" date NOT NULL,
	"category" text NOT NULL,
	"supplier_invoice" text,
	"payment_terms" text DEFAULT 'cash' NOT NULL,
	"due_on" date,
	"subtotal" numeric(12, 2) NOT NULL,
	"tax" numeric(12, 2) NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"cfdi_uuid" text,
	"notes" text,
	"created_by_id" uuid NOT NULL,
	"cancelled_by_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_due_on" CHECK (("expenses"."payment_terms" = 'credit') = ("expenses"."due_on" IS NOT NULL)),
	CONSTRAINT "expenses_total" CHECK ("expenses"."total" = "expenses"."subtotal" + "expenses"."tax" AND "expenses"."total" > 0),
	CONSTRAINT "expenses_cancel_fields" CHECK (("expenses"."cancelled_at" IS NULL) = ("expenses"."cancel_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ALTER COLUMN "receipt_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD COLUMN "expense_id" uuid;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_lines" ADD CONSTRAINT "expense_lines_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expense_sequences" ADD CONSTRAINT "expense_sequences_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expense_lines_expense_id_position_index" ON "expense_lines" USING btree ("expense_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_workshop_id_number_unique" ON "expenses" USING btree ("workshop_id","number");--> statement-breakpoint
CREATE INDEX "expenses_workshop_id_spent_on_index" ON "expenses" USING btree ("workshop_id","spent_on");--> statement-breakpoint
CREATE INDEX "expenses_workshop_id_supplier_id_index" ON "expenses" USING btree ("workshop_id","supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "expenses_workshop_id_cfdi_uuid_unique" ON "expenses" USING btree ("workshop_id","cfdi_uuid") WHERE "expenses"."cfdi_uuid" is not null and "expenses"."cancelled_at" is null;--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_payment_allocations_payment_id_expense_id_index" ON "supplier_payment_allocations" USING btree ("payment_id","expense_id");--> statement-breakpoint
CREATE INDEX "supplier_payment_allocations_expense_id_index" ON "supplier_payment_allocations" USING btree ("expense_id");--> statement-breakpoint
ALTER TABLE "supplier_payment_allocations" ADD CONSTRAINT "supplier_payment_allocations_one_document" CHECK (num_nonnulls("supplier_payment_allocations"."receipt_id", "supplier_payment_allocations"."expense_id") = 1);