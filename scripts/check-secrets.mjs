#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { findSecrets, isForbiddenFile } from "./secret-scan.mjs";

const MAX_BYTES = 2 * 1024 * 1024;
// 掃描已追蹤與已暫存的檔案（含尚未 commit 的新增檔）。
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  encoding: "utf8",
})
  .split("\n")
  .filter(Boolean)
  .filter((f) => f !== "package-lock.json");

const problems = [];
for (const file of files) {
  if (isForbiddenFile(file)) {
    problems.push(`${file}: 此類檔案不得提交（.env、私鑰、資料庫）`);
    continue;
  }
  let stat;
  try {
    stat = lstatSync(file);
  } catch {
    continue; // 已刪除但尚未暫存
  }
  // 只掃一般檔案：符號連結（例如 public/ddragon/cdn → data/cache）本身只存路徑，不跟著讀目標。
  if (!stat.isFile() || stat.size > MAX_BYTES) continue;
  const content = readFileSync(file, "utf8");
  if (content.includes("\u0000")) continue; // 二進位檔
  for (const { name, line } of findSecrets(content)) {
    problems.push(`${file}:${line}: 疑似 ${name}`);
  }
}

if (problems.length > 0) {
  console.error("秘密掃描失敗：\n" + problems.map((p) => `  - ${p}`).join("\n"));
  console.error("若為誤報，請改寫測試資料（例如用明顯的假值），不要停用此檢查。");
  process.exit(1);
}
console.log(`秘密掃描通過（${files.length} 個檔案）。`);
