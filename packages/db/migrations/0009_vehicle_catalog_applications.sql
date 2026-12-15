CREATE TABLE "part_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"part_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"year_from" integer,
	"year_to" integer,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "part_applications_years" CHECK ("part_applications"."year_from" is null or "part_applications"."year_to" is null or "part_applications"."year_from" <= "part_applications"."year_to")
);
--> statement-breakpoint
CREATE TABLE "vehicle_makes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "vehicle_models" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workshop_id" uuid NOT NULL,
	"make_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "make_id" uuid;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "model_id" uuid;--> statement-breakpoint
ALTER TABLE "part_applications" ADD CONSTRAINT "part_applications_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_applications" ADD CONSTRAINT "part_applications_part_id_parts_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."parts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "part_applications" ADD CONSTRAINT "part_applications_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_makes" ADD CONSTRAINT "vehicle_makes_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_workshop_id_workshops_id_fk" FOREIGN KEY ("workshop_id") REFERENCES "public"."workshops"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicle_models" ADD CONSTRAINT "vehicle_models_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "part_applications_part_id_index" ON "part_applications" USING btree ("part_id");--> statement-breakpoint
CREATE INDEX "part_applications_workshop_id_model_id_index" ON "part_applications" USING btree ("workshop_id","model_id");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_makes_workshop_id_name_unique" ON "vehicle_makes" USING btree ("workshop_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "vehicle_models_make_id_name_unique" ON "vehicle_models" USING btree ("make_id",lower("name"));--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_make_id_vehicle_makes_id_fk" FOREIGN KEY ("make_id") REFERENCES "public"."vehicle_makes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_model_id_vehicle_models_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."vehicle_models"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicles_model_id_index" ON "vehicles" USING btree ("model_id");--> statement-breakpoint
-- Los vehículos existentes llenan el catálogo con sus marcas y modelos (sin repetir por mayúsculas).
INSERT INTO "vehicle_makes" ("workshop_id", "name")
SELECT DISTINCT ON ("workshop_id", lower(trim("make"))) "workshop_id", trim("make") FROM "vehicles"
ORDER BY "workshop_id", lower(trim("make")), "created_at";--> statement-breakpoint
UPDATE "vehicles" v SET "make_id" = m."id" FROM "vehicle_makes" m
WHERE m."workshop_id" = v."workshop_id" AND lower(m."name") = lower(trim(v."make"));--> statement-breakpoint
INSERT INTO "vehicle_models" ("workshop_id", "make_id", "name")
SELECT DISTINCT ON ("make_id", lower(trim("model"))) "workshop_id", "make_id", trim("model") FROM "vehicles"
ORDER BY "make_id", lower(trim("model")), "created_at";--> statement-breakpoint
UPDATE "vehicles" v SET "model_id" = mo."id" FROM "vehicle_models" mo
WHERE mo."make_id" = v."make_id" AND lower(mo."name") = lower(trim(v."model"));--> statement-breakpoint
UPDATE "vehicles" v SET "make" = m."name", "model" = mo."name" FROM "vehicle_makes" m, "vehicle_models" mo
WHERE m."id" = v."make_id" AND mo."id" = v."model_id";--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "make_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ALTER COLUMN "model_id" SET NOT NULL;