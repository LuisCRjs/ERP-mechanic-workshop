CREATE TABLE "credit_note_sequences" (
	"workshop_id" uuid PRIMARY KEY NOT NULL,
	"last_number" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "supplier_credit_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"credit_note_id" uuid NOT NULL,
	"receipt_id" uuid,
	"expense_id" uuid,
	"amount" numeric(12, 2) NOT NULL,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "supplier_credit_allocations_amount_positive" CHECK ("supplier_credit_allocations"."amount" > 0),
	CONSTRAINT "supplier_credit_allocations_one_document" CHECK (num_nonnulls("supplier_credit_allocations"."receipt_id", "supplier_credit_allocations"."expense_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "supplier_credit_note_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"credit_note_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"kind" text NOT NULL,
	"description" text NOT NULL,
	"amount" numeric(12, 2) NOT NULL,
	"part_id" uuid,
	"receipt_id" uuid,
	"quantity" numeric(12, 3),
	CONSTRAINT "supplier_credit_note_lines_amount_not_negative" CHECK ("supplier_credit_note_lines"."amount" >= 0),
	CONSTRAINT "supplier_credit_note_lines_kind_fields" CHECK (("supplier_credit_note_lines"."kind" = 'return') = ("supplier_credit_note_lines"."part_id" IS NOT NULL AND "supplier_credit_note_lines"."receipt_id" IS NOT NULL AND "supplier_credit_note_lines"."quantity" > 0)
        AND ("supplier_credit_note_lines"."kind" = 'return' OR ("supplier_credit_note_lines"."part_id" IS NULL AND "supplier_credit_note_lines"."receipt_id" IS NULL AND "supplier_credit_note_lines"."quantity" IS NULL)))
);
--> statement-breakpoint
CREATE TABLE "supplier_credit_notes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"supplier_id" uuid NOT NULL,
	"issued_on" date NOT NULL,
	"supplier_invoice" text,
	"cfdi_uuid" text,
	"subtotal" numeric(12, 2) NOT NULL,
	"tax" numeric(12, 2) NOT NULL,
	"total" numeric(12, 2) NOT NULL,
	"notes" text,
	"created_by_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"cancelled_by_id" uuid,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	CONSTRAINT "supplier_credit_notes_total" CHECK ("supplier_credit_notes"."total" = "supplier_credit_notes"."subtotal" + "supplier_credit_notes"."tax" AND "supplier_credit_notes"."total" > 0),
	CONSTRAINT "supplier_credit_notes_cancel_fields" CHECK (("supplier_credit_notes"."cancelled_at" IS NULL) = ("supplier_credit_notes"."cancel_reason" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_type_fields";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "credit_note_id" uuid;--> statement-breakpoint
ALTER TABLE "credit_note_sequences" ADD CONSTRAINT "credit_note_sequences_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_allocations" ADD CONSTRAINT "supplier_credit_allocations_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_allocations" ADD CONSTRAINT "supplier_credit_allocations_credit_note_id_supplier_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."supplier_credit_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_allocations" ADD CONSTRAINT "supplier_credit_allocations_receipt_id_stock_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."stock_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_allocations" ADD CONSTRAINT "supplier_credit_allocations_expense_id_expenses_id_fk" FOREIGN KEY ("expense_id") REFERENCES "public"."expenses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_allocations" ADD CONSTRAINT "supplier_credit_allocations_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_credit_note_id_supplier_credit_notes_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."supplier_credit_notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_part_id_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."parts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_note_lines" ADD CONSTRAINT "supplier_credit_note_lines_receipt_id_stock_receipts_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."stock_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_credit_notes" ADD CONSTRAINT "supplier_credit_notes_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_credit_allocations_credit_note_id_index" ON "supplier_credit_allocations" USING btree ("credit_note_id");--> statement-breakpoint
CREATE INDEX "supplier_credit_allocations_receipt_id_index" ON "supplier_credit_allocations" USING btree ("receipt_id");--> statement-breakpoint
CREATE INDEX "supplier_credit_allocations_expense_id_index" ON "supplier_credit_allocations" USING btree ("expense_id");--> statement-breakpoint
CREATE INDEX "supplier_credit_note_lines_credit_note_id_position_index" ON "supplier_credit_note_lines" USING btree ("credit_note_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_credit_notes_workshop_id_number_unique" ON "supplier_credit_notes" USING btree ("workshop_id","number");--> statement-breakpoint
CREATE INDEX "supplier_credit_notes_workshop_id_supplier_id_index" ON "supplier_credit_notes" USING btree ("workshop_id","supplier_id");--> statement-breakpoint
CREATE UNIQUE INDEX "supplier_credit_notes_workshop_id_cfdi_uuid_unique" ON "supplier_credit_notes" USING btree ("workshop_id","cfdi_uuid") WHERE "supplier_credit_notes"."cfdi_uuid" is not null and "supplier_credit_notes"."cancelled_at" is null;--> statement-breakpoint
CREATE INDEX "stock_movements_workshop_id_credit_note_id_index" ON "stock_movements" USING btree ("workshop_id","credit_note_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_type_fields" CHECK (("stock_movements"."type" NOT IN ('receipt', 'receipt_cancel') OR "stock_movements"."receipt_id" IS NOT NULL)
        AND ("stock_movements"."type" <> 'adjustment' OR "stock_movements"."reason" IS NOT NULL)
        AND ("stock_movements"."type" NOT IN ('order_out', 'order_return') OR ("stock_movements"."order_id" IS NOT NULL AND "stock_movements"."order_item_id" IS NOT NULL))
        AND ("stock_movements"."type" <> 'order_out' OR "stock_movements"."quantity" < 0)
        AND ("stock_movements"."type" <> 'order_return' OR "stock_movements"."quantity" > 0)
        AND ("stock_movements"."type" NOT IN ('supplier_return', 'supplier_return_cancel') OR ("stock_movements"."receipt_id" IS NOT NULL AND "stock_movements"."credit_note_id" IS NOT NULL))
        AND ("stock_movements"."type" <> 'supplier_return' OR "stock_movements"."quantity" < 0)
        AND ("stock_movements"."type" <> 'supplier_return_cancel' OR "stock_movements"."quantity" > 0));