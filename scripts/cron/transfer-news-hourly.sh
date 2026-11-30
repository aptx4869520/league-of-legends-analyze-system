#!/usr/bin/env bash
# 轉會期每小時轉會消息（原 lol-as-transfer-news-hourly；月份限制在 systemd timer 設定）。
# 個別來源失敗時腳本會沿用上一份並印「⚠」，屬於正常降級。
export JOB=transfer-news-hourly
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "轉會消息" npm run sync:transfer-news -- --fetch-days 3
finish
