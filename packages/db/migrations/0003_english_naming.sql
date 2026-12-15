-- Renombra tablas, columnas y valores de rol al inglés. Solo renombra: no se pierden datos.
ALTER TABLE "talleres" RENAME TO "workshops";--> statement-breakpoint
ALTER TABLE "usuarios" RENAME TO "users";--> statement-breakpoint
ALTER TABLE "sesiones" RENAME TO "sessions";--> statement-breakpoint
ALTER TABLE "cuentas" RENAME TO "accounts";--> statement-breakpoint
ALTER TABLE "verificaciones" RENAME TO "verifications";--> statement-breakpoint
ALTER TABLE "clientes" RENAME TO "customers";--> statement-breakpoint
ALTER TABLE "workshops" RENAME COLUMN "nombre" TO "name";--> statement-breakpoint
ALTER TABLE "users" RENAME COLUMN "taller_id" TO "workshop_id";--> statement-breakpoint
ALTER TABLE "customers" RENAME COLUMN "taller_id" TO "workshop_id";--> statement-breakpoint
ALTER TABLE "customers" RENAME COLUMN "nombre" TO "name";--> statement-breakpoint
ALTER TABLE "customers" RENAME COLUMN "telefono" TO "phone";--> statement-breakpoint
ALTER TABLE "customers" RENAME COLUMN "direccion" TO "address";--> statement-breakpoint
ALTER TABLE "customers" RENAME COLUMN "notas" TO "notes";--> statement-breakpoint
ALTER INDEX "talleres_pkey" RENAME TO "workshops_pkey";--> statement-breakpoint
ALTER INDEX "usuarios_pkey" RENAME TO "users_pkey";--> statement-breakpoint
ALTER INDEX "sesiones_pkey" RENAME TO "sessions_pkey";--> statement-breakpoint
ALTER INDEX "cuentas_pkey" RENAME TO "accounts_pkey";--> statement-breakpoint
ALTER INDEX "verificaciones_pkey" RENAME TO "verifications_pkey";--> statement-breakpoint
ALTER INDEX "clientes_pkey" RENAME TO "customers_pkey";--> statement-breakpoint
ALTER TABLE "sessions" RENAME CONSTRAINT "sesiones_token_unique" TO "sessions_token_unique";--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "usuarios_email_unique" TO "users_email_unique";--> statement-breakpoint
ALTER TABLE "accounts" RENAME CONSTRAINT "cuentas_user_id_usuarios_id_fk" TO "accounts_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "sessions" RENAME CONSTRAINT "sesiones_user_id_usuarios_id_fk" TO "sessions_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "users" RENAME CONSTRAINT "usuarios_taller_id_talleres_id_fk" TO "users_workshop_id_workshops_id_fk";--> statement-breakpoint
ALTER TABLE "customers" RENAME CONSTRAINT "clientes_taller_id_talleres_id_fk" TO "customers_workshop_id_workshops_id_fk";--> statement-breakpoint
ALTER INDEX "cuentas_user_id_index" RENAME TO "accounts_user_id_index";--> statement-breakpoint
ALTER INDEX "sesiones_user_id_index" RENAME TO "sessions_user_id_index";--> statement-breakpoint
ALTER INDEX "usuarios_taller_id_index" RENAME TO "users_workshop_id_index";--> statement-breakpoint
ALTER INDEX "verificaciones_identifier_index" RENAME TO "verifications_identifier_index";--> statement-breakpoint
ALTER INDEX "clientes_taller_id_nombre_index" RENAME TO "customers_workshop_id_name_index";--> statement-breakpoint
ALTER INDEX "clientes_taller_id_telefono_index" RENAME TO "customers_workshop_id_phone_index";--> statement-breakpoint
UPDATE "users" SET "role" = CASE "role"
  WHEN 'recepcion' THEN 'reception'
  WHEN 'mecanico' THEN 'mechanic'
  WHEN 'caja' THEN 'cashier'
  ELSE "role" END;
