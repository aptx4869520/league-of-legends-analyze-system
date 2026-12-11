/**
 * Mac 端：把雲端主機缺的單排對局送上去並匯入（ADR-519）。單排只在 Mac 爬，其他資料仍以主機為準。
 *   npm run push:soloq              # 主機取自 LOLAS_HOST（.env.local，例如 ubuntu@主機位址）
 *   npm run push:soloq -- --dry-run # 只比對與匯出，不上傳
 * 可重複執行：每次都先問主機已有哪些，只送缺的。
 */
import { spawnSync } from "node:child_process";
import { createReadStream, createWriteStream, mkdtempSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { parseArgs } from "node:util";
import { createGzip } from "node:zlib";
import nextEnv from "@next/env";
import Database from "better-sqlite3";
import { resolveDatabasePath } from "@/server/db/client";
import { exportMissing } from "./lib/soloq-sync";

nextEnv.loadEnvConfig(process.cwd());
const { values } = parseArgs({ options: { "dry-run": { type: "boolean", default: false } } });
const host = process.env.LOLAS_HOST;
if (!host) {
  console.error("沒有設定 LOLAS_HOST（.env.local，例如 ubuntu@主機位址）");
  process.exit(2);
}
const SSH = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=20", "-o", "ServerAliveInterval=30"];
const INCOMING = "data/cache/soloq-incoming.sqlite.gz";

function run(cmd: string, args: string[], capture = false): string {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
  });
  if (r.status !== 0) {
    console.error(`${cmd} 失敗（結束代碼 ${r.status ?? r.error?.message}）`);
    throw new Error(cmd);
  }
  return r.stdout ?? "";
}

const dir = mkdtempSync(path.join(os.tmpdir(), "lolas-soloq-"));
try {
  const ids = run("ssh", [...SSH, host, "cd ~/lol-as && npm run -s import:soloq -- --ids"], true)
    .split("\n")
    .filter((l) => /^[A-Z0-9]+_\d+$/.test(l));
  // 主機本來就有數萬場；一場都讀不到代表連線或指令有問題，不要當成全部都缺。
  if (ids.length === 0) throw new Error("主機沒有回傳任何對局 ID");
  const file = path.join(dir, "soloq.sqlite");
  const out = new Database(file);
  const n = exportMissing(out, resolveDatabasePath(), ids);
  out.close();
  console.log(`主機已有 ${ids.length} 場，缺 ${n} 場`);
  if (n > 0) {
    await pipeline(createReadStream(file), createGzip(), createWriteStream(`${file}.gz`));
    console.log(`壓縮後 ${(statSync(`${file}.gz`).size / 1024 / 1024).toFixed(1)} MB`);
    if (!values["dry-run"]) {
      run("scp", ["-q", ...SSH, `${file}.gz`, `${host}:lol-as/${INCOMING}`]);
      run("ssh", [...SSH, host, `cd ~/lol-as && npm run -s import:soloq -- ${INCOMING}`]);
    }
  }
} catch (e) {
  console.error(`單排同步失敗：${(e as Error).message}`);
  process.exitCode = 1;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
