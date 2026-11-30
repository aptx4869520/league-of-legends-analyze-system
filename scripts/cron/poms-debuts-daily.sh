#!/usr/bin/env bash
# 每日 POM 與選手出道日（原 lol-as-poms-debuts-daily）。
export JOB=poms-debuts-daily
# shellcheck source=lib.sh
source "$(dirname "$0")/lib.sh"
step "POM" npm run sync:poms
step "出道日" npm run sync:debuts
finish
