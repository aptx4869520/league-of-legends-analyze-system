#!/usr/bin/env bash
# 每月新造型頭像與原畫（原 lol-as-skin-splashes-monthly）。第 1 步失敗也要跑第 2 步。
export JOB=skins-monthly
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "造型頭像" npm run sync:skins
step "造型原畫" npm run sync:images
finish
