#!/usr/bin/env bash
# 每日職業選手單排、頂尖段位門檻、段位分布（原 lol-as-pro-soloq-daily）。三步互不依賴，前面失敗也照跑。
export JOB=pro-soloq-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "職業選手單排" npm run sync:pro-soloq
step "頂尖段位門檻" npm run sync:apex-cutoffs
step "段位分布" npm run sync:rank-distribution
finish
