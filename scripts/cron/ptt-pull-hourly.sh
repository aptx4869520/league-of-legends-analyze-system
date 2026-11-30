#!/usr/bin/env bash
# 每小時拉下 Mac 抓好的 PTT 頁面、上傳待抓清單（PTT 中轉；PTT 擋機房 IP）。
export JOB=ptt-pull-hourly
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "PTT 中轉" npm run ptt:pull
finish
