#!/usr/bin/env bash
# Respaldo diario de Postgres a S3. Se programa con cron en el servidor
# (ver docs/deploy.md). La retención de 30 días la aplica una regla de ciclo
# de vida del bucket, no este script.
#
# Variables (en /opt/erp/.env): POSTGRES_USER, POSTGRES_DB, BACKUP_BUCKET
# El usuario IAM del servidor solo puede escribir en ese bucket.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./.env; set +a

stamp="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
key="postgres/${POSTGRES_DB}-${stamp}.dump"

docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc \
  | aws s3 cp - "s3://${BACKUP_BUCKET}/${key}" --only-show-errors

echo "Respaldo subido: s3://${BACKUP_BUCKET}/${key}"
