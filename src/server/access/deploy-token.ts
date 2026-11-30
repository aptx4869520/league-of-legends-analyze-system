/**
 * 部署腳本的本機通行證（雲端部署，2026-11-30）：雲端模式（ACCESS_MODE=cloudflare）拒絕所有沒有 Access 登入的請求，
 * `deploy:local` 在主機本機做的健康檢查與預熱也會被擋。部署時產生一組隨機金鑰存在
 * `data/cache/deploy/local-token`（權限 600，只有主機上的這個使用者讀得到），請求帶上 `x-lolas-deploy-token`
 * 就以「匿名、唯讀」通過：只限 GET／HEAD，不給任何身分（不是擁有者也不是朋友），不記入誰在用。
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export const DEPLOY_TOKEN_HEADER = "x-lolas-deploy-token";

const tokenFile = (root = process.cwd()) =>
  path.join(root, "data", "cache", "deploy", "local-token");

let cache: { file: string; mtime: number; value: string } | null = null;

export function readDeployToken(file = tokenFile()): string | null {
  if (!existsSync(file)) return null;
  const { mtimeMs } = statSync(file);
  if (cache && cache.file === file && cache.mtime === mtimeMs) return cache.value;
  const value = readFileSync(file, "utf8").trim();
  cache = { file, mtime: mtimeMs, value };
  return value.length >= 32 ? value : null;
}

/** 部署腳本用：沒有就產生一組（64 字元十六進位）。 */
export function ensureDeployToken(file = tokenFile()): string {
  const existing = readDeployToken(file);
  if (existing) return existing;
  mkdirSync(path.dirname(file), { recursive: true });
  const value = randomBytes(32).toString("hex");
  writeFileSync(file, `${value}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return value;
}

/** 這個請求是否為帶著正確通行證的唯讀部署請求。 */
export function isDeployRequest(
  given: string | null,
  method: string,
  expected: string | null = readDeployToken(),
): boolean {
  if (!given || !expected || (method !== "GET" && method !== "HEAD")) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
