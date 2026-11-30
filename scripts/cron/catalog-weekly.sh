#!/usr/bin/env bash
# 每週英雄與裝備資料（原 lol-as-catalog-weekly）。任一步失敗繼續執行其餘步驟。
export JOB=catalog-weekly
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "英雄與道具資料" npm run sync:catalog
step "圖片" npm run sync:images
step "LoL Wiki" npm run sync:wiki
step "官方改版說明" npm run sync:patches
finish
