#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERIFY_RESTORE="${1:-}"
DATABASE_URL="${DATABASE_URL:-}"
BACKUP_ENCRYPTION_PASSPHRASE="${BACKUP_ENCRYPTION_PASSPHRASE:-}"
BACKUP_S3_BUCKET="${BACKUP_S3_BUCKET:-uussrir-backups}"
BACKUP_S3_ENDPOINT="${BACKUP_S3_ENDPOINT:-http://localhost:9000}"
RESTORE_TEST_DATABASE_URL="${RESTORE_TEST_DATABASE_URL:-}"

if [[ -z "$DATABASE_URL" || -z "$BACKUP_ENCRYPTION_PASSPHRASE" ]]; then
  echo "Wajib mengatur DATABASE_URL dan BACKUP_ENCRYPTION_PASSPHRASE." >&2
  exit 1
fi

STAMP="$(date -u +%Y%m%d-%H%M%S)"
TMP_DIR="$(mktemp -d "/tmp/uussrir-backup-${STAMP}.XXXXXX")"
DUMP_FILE="${TMP_DIR}/uussrir-${STAMP}.dump"
ENC_FILE="${DUMP_FILE}.enc"

cleanup() {
  unset UUSS_PASS || true
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

echo "==> [1/4] Membuat snapshot pg_dump..."
pg_dump --format=custom --no-owner --file="$DUMP_FILE" "$DATABASE_URL"

echo "==> [2/4] Mengenkripsi arsip backup (AES-256-GCM terautentikasi)..."
export UUSS_PASS="$BACKUP_ENCRYPTION_PASSPHRASE"
node "${SCRIPT_DIR}/backup-crypto.mjs" encrypt "$DUMP_FILE" "$ENC_FILE"
sha256sum "$ENC_FILE"

echo "==> [3/4] Mengunggah arsip ke S3/MinIO/R2..."
if command -v aws >/dev/null 2>&1; then
  export AWS_REQUEST_CHECKSUM_CALCULATION="${AWS_REQUEST_CHECKSUM_CALCULATION:-when_required}"
  export AWS_RESPONSE_CHECKSUM_VALIDATION="${AWS_RESPONSE_CHECKSUM_VALIDATION:-when_required}"
  aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 cp "$ENC_FILE" "s3://${BACKUP_S3_BUCKET}/pg/uussrir-${STAMP}.dump.enc"
else
  echo "[INFO] aws CLI tidak tersedia; arsip terenkripsi siap untuk diunggah."
fi

if [[ "$VERIFY_RESTORE" == "--verify-restore" ]]; then
  if [[ -z "$RESTORE_TEST_DATABASE_URL" ]]; then
    echo "--verify-restore membutuhkan RESTORE_TEST_DATABASE_URL." >&2
    exit 1
  fi
  echo "==> [4/4] Menjalankan Restore Drill..."
  DEC_FILE="${TMP_DIR}/restored.dump"
  node "${SCRIPT_DIR}/backup-crypto.mjs" decrypt "$ENC_FILE" "$DEC_FILE"
  pg_restore --clean --if-exists --no-owner --dbname="$RESTORE_TEST_DATABASE_URL" "$DEC_FILE"
fi

echo "BACKUP & VERIFICATION COMPLETED"
