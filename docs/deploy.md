# Deploy a Lightsail (entorno de prueba)

Una instancia con Docker Compose: Caddy (HTTPS + front), API y Postgres.
Cada push a `main` con CI en verde publica las imágenes en GHCR y las despliega por SSH
(`.github/workflows/deploy.yml`), siempre que exista la variable `DEPLOY_ENABLED=true`.

## 1. AWS (lo hace una persona, en la consola)

1. Cuenta de AWS con **MFA en la cuenta raíz**. Para el día a día, un usuario IAM propio.
2. **Alerta de presupuesto** (Billing → Budgets), por ejemplo 20 USD/mes.
3. **Lightsail**: instancia Linux (Ubuntu LTS), plan de 2 GB, en la región elegida.
   - **IP estática** adjunta a la instancia.
   - Firewall de la instancia: abiertos 80 y 443 (TCP y UDP 443); 22 solo desde tu IP.
   - Activar **snapshots automáticos**.
4. **S3**: un bucket privado para respaldos, con regla de ciclo de vida que expire `postgres/` a los 30 días.
5. **IAM**: usuario `erp-backup` con permiso solo de `s3:PutObject` y `s3:ListBucket` sobre ese bucket.

## 2. Dominio

Registro **A** de `app.<dominio>` hacia la IP estática. Si el DNS está en Cloudflare, déjalo
en "DNS only" (nube gris) para que Caddy obtenga el certificado.

## 3. Preparar el servidor (una vez)

Si al crear la instancia pegaste el *launch script* de abajo, Docker, el AWS CLI y `/opt/erp`
ya están listos. Si no, hazlo a mano:

```bash
sudo apt-get update && sudo apt-get install -y docker.io docker-compose-v2
sudo snap install aws-cli --classic        # en Ubuntu 24.04 ya no está en apt
sudo usermod -aG docker "$USER"            # volver a entrar a la sesión
sudo mkdir -p /opt/erp && sudo chown "$USER" /opt/erp
```

Launch script (sin secretos: queda visible en la consola):

```bash
#!/bin/bash
set -euxo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io docker-compose-v2 ca-certificates curl
snap install aws-cli --classic
systemctl enable --now docker
usermod -aG docker ubuntu
mkdir -p /opt/erp
chown ubuntu:ubuntu /opt/erp
```

Lo que lleva secretos se hace por SSH:

```bash
cd /opt/erp
# Login a GHCR con un token (classic) con permiso read:packages
echo "<TOKEN>" | docker login ghcr.io -u <usuario-github> --password-stdin
aws configure   # credenciales del usuario erp-backup
```

Crear `/opt/erp/.env` (permisos `chmod 600`) con, como mínimo:

```
DOMAIN=app.<dominio>
POSTGRES_USER=erp
POSTGRES_PASSWORD=<aleatoria: openssl rand -base64 24>
POSTGRES_DB=erp
BETTER_AUTH_SECRET=<aleatoria: openssl rand -base64 32>
ADMIN_EMAIL=...
ADMIN_PASSWORD=...        # al menos 8 caracteres; cámbiala desde la app tras entrar
ANTHROPIC_API_KEY=...     # opcional
API_IMAGE=ghcr.io/<usuario-github-en-minúsculas>/erp-taller-api:latest
WEB_IMAGE=ghcr.io/<usuario-github-en-minúsculas>/erp-taller-web:latest
BACKUP_BUCKET=<nombre-del-bucket>
```

Postgres **no** publica puertos. Los secretos viven solo en este archivo, nunca en el repositorio.

## 4. GitHub

Clave SSH solo para deploy: `ssh-keygen -t ed25519 -f deploy_key -N ""`; la pública va a
`~/.ssh/authorized_keys` del servidor. En Settings → Secrets and variables → Actions:

| Secreto | Valor |
|---|---|
| `LIGHTSAIL_HOST` | IP estática |
| `LIGHTSAIL_USER` | usuario SSH (p. ej. `ubuntu`) |
| `LIGHTSAIL_SSH_KEY` | contenido de `deploy_key` (privada) |
| `LIGHTSAIL_KNOWN_HOSTS` | salida de `ssh-keyscan -t ed25519 <IP>` (verifica la huella en la consola de Lightsail) |

Después, la variable `DEPLOY_ENABLED` = `true` y lanzar **Actions → Deploy → Run workflow**.

## 5. Respaldos

```bash
crontab -e
15 3 * * * /opt/erp/backup.sh >> /var/log/erp-backup.log 2>&1
```

**Probar la restauración** (antes de meter datos reales), en una base aparte:

```bash
aws s3 cp s3://<bucket>/postgres/<archivo>.dump - | \
  docker compose -f docker-compose.prod.yml exec -T postgres \
  sh -c 'createdb -U "$POSTGRES_USER" restore_test && pg_restore -U "$POSTGRES_USER" -d restore_test --no-owner'
```

## 6. Verificar

- `https://app.<dominio>/api/health` responde `ok`.
- Entrar con el Administrador inicial y cambiar su contraseña.
- `docker compose -f docker-compose.prod.yml ps` con los tres servicios sanos.
