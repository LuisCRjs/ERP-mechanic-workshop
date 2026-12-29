#!/usr/bin/env bash
# Crea en AWS lo que usa el ERP: bucket de fotos, bucket de respaldos, correo (SES)
# y tres usuarios IAM que solo pueden hacer lo suyo. Se puede repetir sin problema:
# lo que ya existe se deja y solo se crea lo que falta.
#
# Se corre en AWS CloudShell (consola de AWS → ícono de terminal, arriba a la derecha):
#   bash aws-setup.sh facturas@tu-dominio.com
#
# Al final escribe lo que va en .env. Las claves se muestran UNA sola vez.
#
# Opcional: REGION (la de CloudShell; las cuentas nuevas de AWS solo dejan usar la suya), PHOTOS_BUCKET, BACKUP_BUCKET (si ya tienes uno).
set -euo pipefail

MAIL_FROM="${1:-}"
if [[ ! "$MAIL_FROM" =~ ^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]]; then
  echo "Uso: bash aws-setup.sh facturas@tu-dominio.com" >&2
  exit 1
fi
REGION="${REGION:-${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-1}}}"
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"
DOMAIN="${MAIL_FROM#*@}"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
PHOTOS_BUCKET="${PHOTOS_BUCKET:-erp-taller-fotos-$ACCOUNT}"
BACKUP_BUCKET="${BACKUP_BUCKET:-erp-taller-respaldos-$ACCOUNT}"
export AWS_PAGER=""

# Gmail, Outlook y demás no son tuyos: ahí se verifica solo el correo, no el dominio.
case "$DOMAIN" in
  gmail.com | hotmail.com | outlook.com | outlook.es | live.com | live.com.mx | yahoo.com | yahoo.com.mx | icloud.com)
    echo "Con una cuenta de $DOMAIN los correos de Amazon suelen caer en spam o rebotar." >&2
    echo "Usa un dominio propio, o manda con esa cuenta directamente (ver SMTP_URL en .env.example)." >&2
    exit 1
    ;;
esac

echo "Cuenta $ACCOUNT, región $REGION"

make_bucket() {
  local bucket="$1"
  if aws s3api head-bucket --bucket "$bucket" --expected-bucket-owner "$ACCOUNT" >/dev/null 2>&1; then
    echo "  $bucket ya existe"
  elif [[ "$REGION" == us-east-1 ]]; then
    aws s3api create-bucket --bucket "$bucket" --region "$REGION" >/dev/null
    echo "  $bucket creado"
  else
    aws s3api create-bucket --bucket "$bucket" --region "$REGION" --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null
    echo "  $bucket creado"
  fi
  # Nadie de fuera puede ver lo que hay adentro.
  aws s3api put-public-access-block --bucket "$bucket" --public-access-block-configuration \
    BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
}

echo "Buckets"
make_bucket "$PHOTOS_BUCKET"
make_bucket "$BACKUP_BUCKET"
# Los respaldos se borran a los 30 días. No se toca si el bucket ya tenía sus reglas.
if ! aws s3api get-bucket-lifecycle-configuration --bucket "$BACKUP_BUCKET" >/dev/null 2>&1; then
  aws s3api put-bucket-lifecycle-configuration --bucket "$BACKUP_BUCKET" --lifecycle-configuration \
    '{"Rules":[{"ID":"respaldos-30-dias","Status":"Enabled","Filter":{"Prefix":"postgres/"},"Expiration":{"Days":30}}]}' >/dev/null
fi

make_user() {
  local user="$1" policy="$2"
  aws iam get-user --user-name "$user" >/dev/null 2>&1 || aws iam create-user --user-name "$user" >/dev/null
  aws iam put-user-policy --user-name "$user" --policy-name erp --policy-document "$policy"
}
# Deja "ID SECRETO" en KEY; vacío si el usuario ya tenía clave (AWS no la vuelve a mostrar).
make_key() {
  KEY=""
  if [[ "$(aws iam list-access-keys --user-name "$1" --query 'length(AccessKeyMetadata)' --output text)" == 0 ]]; then
    KEY="$(aws iam create-access-key --user-name "$1" --query 'AccessKey.[AccessKeyId,SecretAccessKey]' --output text)"
  fi
}

echo "Usuarios"
make_user erp-photos "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":[\"s3:PutObject\",\"s3:GetObject\",\"s3:DeleteObject\"],\"Resource\":\"arn:aws:s3:::$PHOTOS_BUCKET/*\"}]}"
make_user erp-backup "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:PutObject\",\"Resource\":\"arn:aws:s3:::$BACKUP_BUCKET/*\"},{\"Effect\":\"Allow\",\"Action\":\"s3:ListBucket\",\"Resource\":\"arn:aws:s3:::$BACKUP_BUCKET\"}]}"
make_user erp-mail "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"ses:SendRawEmail\",\"Resource\":\"*\",\"Condition\":{\"StringEquals\":{\"ses:FromAddress\":\"$MAIL_FROM\"}}}]}"
echo "  erp-photos, erp-backup y erp-mail listos"

echo "Correo"
aws sesv2 get-email-identity --email-identity "$DOMAIN" --region "$REGION" >/dev/null 2>&1 ||
  aws sesv2 create-email-identity --email-identity "$DOMAIN" --region "$REGION" >/dev/null
VERIFIED="$(aws sesv2 get-email-identity --email-identity "$DOMAIN" --region "$REGION" --query VerifiedForSendingStatus --output text)"
TOKENS="$(aws sesv2 get-email-identity --email-identity "$DOMAIN" --region "$REGION" --query DkimAttributes.Tokens --output text)"
PRODUCTION="$(aws sesv2 get-account --region "$REGION" --query ProductionAccessEnabled --output text)"

# La contraseña de SMTP se calcula de la clave del usuario:
# https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html
smtp_password() {
  SECRET="$1" REGION="$REGION" python3 - <<'PY'
import base64, hashlib, hmac, os
key = ("AWS4" + os.environ["SECRET"]).encode()
for part in ("11111111", os.environ["REGION"], "ses", "aws4_request", "SendRawEmail"):
    key = hmac.new(key, part.encode(), hashlib.sha256).digest()
print(base64.b64encode(b"\x04" + key).decode())
PY
}
urlencode() { python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1"; }

echo
echo "════ Para .env ═══════════════════════════════════════════"
echo "AWS_REGION=$REGION"
echo "PHOTOS_BUCKET=$PHOTOS_BUCKET"
make_key erp-photos
if [[ -n "$KEY" ]]; then
  read -r id secret <<<"$KEY"
  echo "PHOTOS_AWS_ACCESS_KEY_ID=$id"
  echo "PHOTOS_AWS_SECRET_ACCESS_KEY=$secret"
else
  echo "# erp-photos ya tenía clave: usa la que guardaste (o bórrala en IAM y repite)"
fi
echo "MAIL_FROM=$MAIL_FROM"
make_key erp-mail
if [[ -n "$KEY" ]]; then
  read -r id secret <<<"$KEY"
  echo "SMTP_URL=smtps://$id:$(urlencode "$(smtp_password "$secret")")@email-smtp.$REGION.amazonaws.com:465"
else
  echo "# erp-mail ya tenía clave: usa el SMTP_URL que guardaste (o bórrala en IAM y repite)"
fi
echo "BACKUP_BUCKET=$BACKUP_BUCKET"
make_key erp-backup
if [[ -n "$KEY" ]]; then
  read -r id secret <<<"$KEY"
  echo
  echo "════ Para los respaldos: \`aws configure\` en el servidor ══"
  echo "Access Key ID:     $id"
  echo "Secret Access Key: $secret"
  echo "Region:            $REGION"
fi
echo "══════════════════════════════════════════════════════════"

if [[ "$VERIFIED" != True ]]; then
  echo
  echo "FALTA 1: agrega estos registros en el DNS de $DOMAIN y espera a que Amazon los vea:"
  for token in $TOKENS; do
    echo "  CNAME  $token._domainkey.$DOMAIN  →  $token.dkim.amazonses.com"
  done
  echo "  TXT    _dmarc.$DOMAIN  →  v=DMARC1; p=none   (solo si no tienes uno)"
fi
if [[ "$PRODUCTION" != True ]]; then
  echo
  echo "FALTA 2: pide a Amazon que active la cuenta (SES → Account dashboard → Request production access)."
  echo "  Mientras tanto solo se puede mandar a correos verificados."
fi
