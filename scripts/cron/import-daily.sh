#!/usr/bin/env bash
# 每日匯入比賽結果，再補 Oracle's Elixir 數據（原 Claude 排程 lol-as-import-daily）。第 1 步失敗也要跑第 2 步。
export JOB=import-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "比賽結果匯入" npm run import:daily
step "Oracle's Elixir 補數據" npm run sync:oracles
finish
