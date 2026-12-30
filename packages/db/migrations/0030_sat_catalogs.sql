CREATE TABLE "sat_catalog_version" (
	"id" integer PRIMARY KEY NOT NULL,
	"version" text NOT NULL,
	CONSTRAINT "sat_catalog_version_single" CHECK ("sat_catalog_version"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "sat_products" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"synonyms" text,
	"search" "tsvector" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sat_units" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"symbol" text
);
--> statement-breakpoint
CREATE INDEX "sat_products_search_index" ON "sat_products" USING gin ("search");