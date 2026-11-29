#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

if [[ ! -f ".env" ]]; then
  echo "File .env belum ada. Salin .env.example menjadi .env dan isi secret produksi terlebih dahulu." >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source ".env"
set +a

if [[ -z "${AUTH_SECRET:-}" || "${AUTH_SECRET}" == *"replace-with"* || "${AUTH_SECRET}" == *"dev-local"* ]]; then
  echo "AUTH_SECRET di .env masih kosong atau memakai placeholder." >&2
  exit 1
fi

if [[ -z "${ENCRYPTION_MASTER_KEY:-}" || "${ENCRYPTION_MASTER_KEY}" == *"replace-with"* || "${ENCRYPTION_MASTER_KEY}" == *"dev-local"* ]]; then
  echo "ENCRYPTION_MASTER_KEY di .env masih kosong atau memakai placeholder." >&2
  exit 1
fi

echo "==> [1/5] Membangun seluruh paket & dist statis..."
pnpm run build

echo "==> [2/5] Menjalankan Docker Compose produksi dengan Caddy HTTPS..."
export CADDYFILE_PATH="../caddy/Caddyfile"
docker compose --env-file .env -f infra/docker/docker-compose.yml --profile full up -d --build

echo "==> [3/5] Menjalankan migrasi Drizzle PostgreSQL..."
pnpm run db:migrate

if command -v psql >/dev/null 2>&1 && [[ -n "${DATABASE_URL:-}" ]]; then
  echo "==> [4/5] Memasang indeks Hybrid RAG pgvector..."
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f packages/db/src/sql/phase1_rag_indexes.sql
else
  echo "==> [4/5] psql tidak ditemukan di host; lewati phase1_rag_indexes.sql atau jalankan manual ke PostgreSQL."
fi

echo "==> [5/5] Menjalankan seed awal (idempoten) & pemeriksaan healthz..."
pnpm run db:seed
curl -fsS http://127.0.0.1:8080/healthz
echo ""
echo "DEPLOYMENT VPS PRODUKSI SELESAI"
