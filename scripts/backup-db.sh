#!/usr/bin/env bash
# Hisaab MongoDB Production Backup Script
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/var/backups/hisaab}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
TARGET_DIR="${BACKUP_DIR}/hisaab_backup_${TIMESTAMP}"
ARCHIVE_FILE="${BACKUP_DIR}/hisaab_backup_${TIMESTAMP}.tar.gz"

MONGODB_URI="${MONGODB_URI:-mongodb://127.0.0.1:27017/hisaab}"

echo "=========================================="
echo "Starting Hisaab MongoDB Backup: ${TIMESTAMP}"
echo "=========================================="

mkdir -p "${BACKUP_DIR}"

# Run mongodump
mongodump --uri="${MONGODB_URI}" --out="${TARGET_DIR}" --gzip

# Create tar archive
tar -czf "${ARCHIVE_FILE}" -C "${BACKUP_DIR}" "hisaab_backup_${TIMESTAMP}"
rm -rf "${TARGET_DIR}"

echo "Backup archive successfully created: ${ARCHIVE_FILE}"

# Retention policy: Keep backups for 30 days
find "${BACKUP_DIR}" -type f -name "hisaab_backup_*.tar.gz" -mtime +30 -exec rm -f {} \;
echo "Old backups pruned (>30 days)."
