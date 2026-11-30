#!/usr/bin/env bash
# 每日拉下 Mac 上傳的教練去背照並合併索引（雲端部署 1-6）。
export JOB=media-pull-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "教練去背照" npm run pull:media
finish
