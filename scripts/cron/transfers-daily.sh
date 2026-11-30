#!/usr/bin/env bash
# 每日轉會資料（原 lol-as-transfers-auto）：
# 1. sync:transfers --auto 自己判斷今天要不要查；失敗就停止，不跑後面。
# 2. 真的同步了（輸出沒有「略過：」）才更新教練名單、任期、照片、新人、歷年教練；個別失敗繼續。
# 3. 公開轉會頁：只換資料、不重新建置（--skip-build 是刻意的，未完成的程式改動不能被自動公開）。
#    需要 wrangler 的 Cloudflare 授權，主機上設定 TRANSFERS_PUBLIC_DEPLOY=1（並設好 CLOUDFLARE_API_TOKEN）才執行。
export JOB=transfers-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
if ! step "轉會同步" npm run sync:transfers -- --auto; then
  finish
fi
if printf '%s' "$LAST_OUTPUT" | grep -q "略過："; then
  echo "[$JOB] 今天不需要同步轉會，略過教練與照片更新"
else
  step "教練名單與職稱" npm run sync:staff
  step "教練任期" npm run sync:coach-tenures
  step "隊伍 Logo 與照片" npm run sync:media
  step "新人資料" npm run sync:newcomers
  step "歷年賽事教練" npm run sync:tournament-coaches
fi
if [ "${TRANSFERS_PUBLIC_DEPLOY:-}" = "1" ]; then
  step "公開轉會頁" npm run export:transfers -- --skip-build --deploy --if-newer
else
  echo "[$JOB] 沒有設定 TRANSFERS_PUBLIC_DEPLOY=1，不更新公開轉會頁"
fi
finish
