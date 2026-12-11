#!/usr/bin/env bash
# 單排更新一條龍（ADR-519，只在 Mac 執行）：補抓 → 重算 Off-meta → 把缺的對局送上雲端並在主機重算。
#   npm run update:soloq                      # 最近 14 天
#   npm run update:soloq -- 3d                # 指定範圍
#   npm run update:soloq -- 14d --wait <PID>  # 先等已在執行的爬蟲結束，再接著檢查與上傳
# 補抓中斷會重試（已抓過的對局不重抓）；上傳失敗每 10 分鐘重試。
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
WINDOW="${1:-14d}"
WAIT_PID=""
[ "${2:-}" = "--wait" ] && WAIT_PID="${3:-}"
TRIES=5
log() { echo "[update-soloq] $(date '+%F %T') $*"; }

# retry <等待秒數> <名稱> <指令...>
retry() {
  local pause="$1" name="$2" i
  shift 2
  for ((i = 1; i <= TRIES; i++)); do
    log "▶ ${name}（第 ${i} 次）"
    if "$@"; then
      log "◀ ${name} 完成"
      return 0
    fi
    log "◀ ${name} 失敗"
    [ "$i" -lt "$TRIES" ] && sleep "$pause"
  done
  return 1
}

if [ -n "$WAIT_PID" ]; then
  log "等待爬蟲 PID $WAIT_PID 結束"
  while kill -0 "$WAIT_PID" 2>/dev/null; do sleep 60; done
  log "爬蟲已結束"
fi
# 等待的爬蟲若正常抓完，最近一次爬取紀錄是 succeeded，就不重抓。
if [ -n "$WAIT_PID" ] && npx tsx scripts/lib/soloq-last-run.mts; then
  log "補抓已正常完成"
else
  retry 600 "補抓 $WINDOW" npm run -s crawl:soloq -- --window "$WINDOW" || exit 1
fi
npm run -s build:off-meta || log "Off-meta 沿用上一份"
retry 600 "上傳到雲端" npm run -s push:soloq || exit 1
log "全部完成"
