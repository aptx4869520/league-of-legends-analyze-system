#!/usr/bin/env bash
# 每週盃賽賽程與名次（原 lol-as-cups-weekly）。
export JOB=cups-weekly
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "盃賽" npm run sync:cups -- --from 2023 --confirm
finish
