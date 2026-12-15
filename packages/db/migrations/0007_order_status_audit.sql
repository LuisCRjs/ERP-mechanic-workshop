CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"action" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "status_before_cancel" text;--> statement-breakpoint
ALTER TABLE "service_orders" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_workshop_id_entity_type_entity_id_created_at_index" ON "audit_log" USING btree ("workshop_id","entity_type","entity_id","created_at");--> statement-breakpoint
-- Las órdenes que ya existían arrancan su historial con la recepción.
INSERT INTO "audit_log" ("workshop_id", "entity_type", "entity_id", "action", "actor_id", "data", "created_at")
SELECT "workshop_id", 'service_order', "id", 'created', "received_by_id", '{}'::jsonb, "created_at" FROM "service_orders";
