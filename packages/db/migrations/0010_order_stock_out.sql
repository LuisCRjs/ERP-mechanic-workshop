ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_type_fields";--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "order_id" uuid;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "order_item_id" uuid;--> statement-breakpoint
CREATE INDEX "stock_movements_workshop_id_order_id_index" ON "stock_movements" USING btree ("workshop_id","order_id");--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_type_fields" CHECK (("stock_movements"."type" NOT IN ('receipt', 'receipt_cancel') OR "stock_movements"."receipt_id" IS NOT NULL)
        AND ("stock_movements"."type" <> 'adjustment' OR "stock_movements"."reason" IS NOT NULL)
        AND ("stock_movements"."type" NOT IN ('order_out', 'order_return') OR ("stock_movements"."order_id" IS NOT NULL AND "stock_movements"."order_item_id" IS NOT NULL))
        AND ("stock_movements"."type" <> 'order_out' OR "stock_movements"."quantity" < 0)
        AND ("stock_movements"."type" <> 'order_return' OR "stock_movements"."quantity" > 0));