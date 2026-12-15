CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"plates" text,
	"vin" text,
	"make" text NOT NULL,
	"model" text NOT NULL,
	"year" integer,
	"color" text,
	"engine" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicles_workshop_id_customer_id_index" ON "vehicles" USING btree ("workshop_id","customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_workshop_id_plates_unique" ON "vehicles" USING btree ("workshop_id","plates") WHERE "vehicles"."plates" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_workshop_id_vin_unique" ON "vehicles" USING btree ("workshop_id","vin") WHERE "vehicles"."vin" is not null;