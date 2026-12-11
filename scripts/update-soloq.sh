#!/usr/bin/env bash
# 單排更新一條龍（ADR-519、ADR-520，只在 Mac 執行）：補抓 → 重算 Off-meta → 把缺的對局送上雲端並在主機重算。
#   npm run update:soloq                      # 最近 14 天
#   npm run update:soloq -- 3d                # 指定範圍（launchd 的 com.lol-as.soloq 每天 01:00 執行這個）
#   npm run update:soloq -- 14d --wait <PID>  # 先等已在執行的爬蟲結束，再接著檢查與上傳
# 已有更新或爬蟲在跑時直接略過。補抓中斷會重試（已抓過的對局不重抓）；上傳失敗每 10 分鐘重試；
# 最後仍失敗時跳出 macOS 通知。
# 執行中不要直接改這個檔（bash 邊讀邊跑），用新檔案取代。
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1
WINDOW="${1:-14d}"
WAIT_PID=""
[ "${2:-}" = "--wait" ] && WAIT_PID="${3:-}"
TRIES=5
LOCKS="data/cache/cron"
mkdir -p "$LOCKS"
log() { echo "[update-soloq] $(date '+%F %T') $*"; }

fail() {
  log "$1，這次放棄"
  osascript -e "display notification \"$1\" with title \"Wardlight 單排更新\"" >/dev/null 2>&1
  exit 1
}

# alive <鎖檔> <指令關鍵字>：鎖檔的行程還在，而且真的是那支程式（PID 可能被別的程式重複使用）。
alive() {
  local pid
  pid="$(cat "$LOCKS/$1" 2>/dev/null)"
  [ -n "$pid" ] && ps -p "$pid" -o command= 2>/dev/null | grep -q "$2"
}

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

if alive update-soloq.pid update-soloq; then
  log "已有單排更新在執行，這次略過"
  exit 0
fi
if [ -z "$WAIT_PID" ] && alive crawl-soloq.pid crawl-soloq; then
  log "已有單排爬取在執行，這次略過"
  exit 0
fi
echo $$ >"$LOCKS/update-soloq.pid"
trap 'rm -f "$LOCKS/update-soloq.pid"' EXIT

if [ -n "$WAIT_PID" ]; then
  log "等待爬蟲 PID $WAIT_PID 結束"
  while kill -0 "$WAIT_PID" 2>/dev/null; do sleep 60; done
  log "爬蟲已結束"
fi
# 等待的爬蟲若正常抓完，最近一次爬取紀錄是 succeeded，就不重抓。
if [ -n "$WAIT_PID" ] && npx tsx scripts/lib/soloq-last-run.mts; then
  log "補抓已正常完成"
else
  retry 600 "補抓 $WINDOW" npm run -s crawl:soloq -- --window "$WINDOW" || fail "單排補抓失敗"
fi
npm run -s build:off-meta || log "Off-meta 沿用上一份"
retry 600 "上傳到雲端" npm run -s push:soloq || fail "單排上傳雲端失敗"
log "全部完成"
