/**
 * 檢查 Oracle's Elixir 當年 CSV 有沒有更新，有就下載，再補本機對局的 15 分鐘差距與首物件（ADR-105）。
 * 每日排程 lol-as-import-daily 在 import:daily 之後執行。檔案沒變也會補一次：今天才匯入的對局可能對得上舊檔。
 * 接著補 BP 順序、結算賽前預測，勝率與下一手模型檔超過 7 天就重新擬合（ADR-109、131）。
 *   npm run sync:oracles
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { oracleFileName, syncOracleCsv } from "@/server/providers/oracles-elixir/download";

const year = new Date().getFullYear();
const dir = path.join(process.cwd(), "data", "imports", "oracles");

try {
  const r = await syncOracleCsv({ year, dir });
  const mb = (r.size / 1024 / 1024).toFixed(1);
  console.log(
    r.status === "updated" ? `已下載新檔（${mb} MB）。` : `檔案沒有變更（${mb} MB），不下載。`,
  );
} catch (error) {
  // 下載失敗不影響舊檔，仍用舊檔補欄位，但結束代碼要讓排程知道。
  console.error(`下載失敗：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}

const run = spawnSync(
  "npx",
  [
    "tsx",
    "scripts/enrich-oracles.mts",
    path.join(dir, oracleFileName(year)),
    "--confirm",
    "--rolling-backup",
  ],
  { stdio: "inherit" },
);
if (run.status !== 0) process.exitCode = 1;

for (const args of [
  [
    "scripts/enrich-draft-order.mts",
    path.join(dir, oracleFileName(year)),
    "--confirm",
    "--rolling-backup",
  ],
  ["scripts/settle-draft-predictions.mts"],
  ["scripts/fit-draft-win.mts", "--if-older-than", "7"],
  ["scripts/fit-draft-model.mts", "--if-older-than", "7"],
  ["scripts/fit-comp-model.mts", "--if-older-than", "7"],
  // 選角自評的回測走勢（ADR-139）：有新比賽就要更新。
  ["scripts/backtest-draft-hits.mts"],
]) {
  const step = spawnSync("npx", ["tsx", ...args], { stdio: "inherit" });
  if (step.status !== 0) process.exitCode = 1;
}
