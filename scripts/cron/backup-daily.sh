#!/usr/bin/env bash
# 每日資料庫備份上傳 S3（雲端部署 1-5）。
export JOB=backup-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "資料庫備份" npm run backup:db
finish
