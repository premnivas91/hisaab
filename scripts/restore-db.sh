#!/usr/bin/env bash
# Hisaab MongoDB Restore & Disaster Recovery Script
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.tar.gz> [mongodb-uri]"
  exit 1
fi

BACKUP_ARCHIVE="$1"
MONGODB_URI="${2:-mongodb://127.0.0.1:27017/hisaab}"

echo "=========================================="
echo "Hisaab Disaster Recovery: Database Restore"
echo "Target MongoDB: ${MONGODB_URI}"
echo "Archive File:   ${BACKUP_ARCHIVE}"
echo "=========================================="

read -p "WARNING: This operation will overwrite existing data. Proceed? (y/N) " confirm
if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
  echo "Restore aborted by user."
  exit 0
fi

TEMP_RESTORE_DIR=$(mktemp -d)
tar -xzf "${BACKUP_ARCHIVE}" -C "${TEMP_RESTORE_DIR}"

mongorestore --uri="${MONGODB_URI}" --drop --gzip "${TEMP_RESTORE_DIR}"/*

rm -rf "${TEMP_RESTORE_DIR}"
echo "Database successfully restored and indexes rebuilt."
