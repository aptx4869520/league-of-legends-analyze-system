#!/usr/bin/env bash
# 固定排程共用函式（雲端部署 1-3，使用者 2026-11-30）：取代 Claude 桌面版的排程工作，主機上由 systemd timer 執行。
# 用法：在工作腳本開頭設定 JOB=<名稱> 再 source 這個檔案，之後用 step 執行每一步、最後呼叫 finish。
# - 切到專案根目錄；同一個工作上一次還沒跑完就略過（Linux 用 flock；macOS 沒有 flock 時不加鎖，只供本機測試）。
# - 每一步印出開始、結束時間與真正的結束代碼（輸出交給 journald 保存，用 journalctl -u lol-as-cron@<工作> 查看）。
# - 任一步失敗不會中斷後面的步驟（除非工作腳本自己決定），最後以結束代碼 1 回報失敗的步驟。
set -u
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT" || exit 1
: "${JOB:?請先設定 JOB}"
mkdir -p "$ROOT/data/cache/cron"
exec 9>"$ROOT/data/cache/cron/$JOB.lock"
if command -v flock >/dev/null 2>&1 && ! flock -n 9; then
  echo "[$JOB] 上一次還在執行，這次略過"
  exit 0
fi

FAILED=()
# 給工作腳本讀取（例如判斷「略過：」），shellcheck 看不到跨檔使用。
# shellcheck disable=SC2034
LAST_OUTPUT=""

# step <名稱> <指令...>：執行並記錄結束代碼；輸出同時留在 LAST_OUTPUT 給工作腳本判斷（例如「略過：」）。
step() {
  local name="$1"
  shift
  local out code
  out="$(mktemp)"
  echo "[$JOB] $(date '+%F %T') ▶ $name"
  "$@" 2>&1 | tee "$out"
  code=${PIPESTATUS[0]}
  # shellcheck disable=SC2034
  LAST_OUTPUT="$(cat "$out")"
  rm -f "$out"
  echo "[$JOB] $(date '+%F %T') ◀ $name 結束代碼 $code"
  [ "$code" -eq 0 ] || FAILED+=("$name($code)")
  return "$code"
}

finish() {
  if [ "${#FAILED[@]}" -gt 0 ]; then
    echo "[$JOB] 有步驟失敗：${FAILED[*]}"
    exit 1
  fi
  echo "[$JOB] 全部完成"
  exit 0
}
