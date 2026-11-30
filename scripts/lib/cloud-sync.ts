/**
 * 雲端主機與 Mac 之間的資料互通共用邏輯（雲端部署 1-5、1-6，使用者 2026-11-30）。
 *
 * - 資料以主機為準：主機每天把資料庫快照備份到 S3（`db/`），Mac 需要時下載最新一份（pull:db）。
 * - 教練去背照只能在 macOS 產生（Vision）：Mac 上傳到 S3（`media/coach-cutouts/`），主機每天拉下來合併進索引。
 * - 物件儲存用 Cloudflare R2（S3 相容，10GB 內免費；使用者 2026-11-30 改用 OVH 主機後取代 AWS S3），
 *   呼叫 `aws` 指令並指定 R2 的端點，不另外加套件。
 * 環境變數（.env.local，不進 git）：
 * - LOLAS_S3_BUCKET：桶名稱
 * - LOLAS_S3_ENDPOINT：R2 端點 `https://<帳號 ID>.r2.cloudflarestorage.com`（沒設就是 AWS S3）
 * - LOLAS_S3_PROFILE：`~/.aws/credentials` 裡放 R2 金鑰的設定檔名稱（例如 lolas-r2；金鑰只放這個檔，權限 600）
 */
import { spawnSync } from "node:child_process";

export const DB_PREFIX = "db/";
export const MEDIA_PREFIX = "media/coach-cutouts/";
export const MANIFEST = "manifest.json";
/** PTT 中轉（Mac 抓、主機讀；src/server/providers/ptt/relay.ts）：`ptt/pages/*.json` 與主機的 `ptt/wanted.json`。 */
export const PTT_PREFIX = "ptt/";

const BACKUP_RE = /^db\/app-(\d{8})-(\d{6})Z\.sqlite\.gz$/;

/** 備份檔的 S3 key：`db/app-20261130-043000Z.sqlite.gz`（UTC，字串排序＝時間排序）。 */
export function backupKey(now: Date): string {
  const iso = now.toISOString(); // 2026-11-30T04:30:00.000Z
  return `${DB_PREFIX}app-${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 19).replace(/:/g, "")}Z.sqlite.gz`;
}

/** 從 S3 列出的 key 中挑出最新一份備份；不符合命名的忽略。 */
export function latestBackupKey(keys: string[]): string | null {
  const valid = keys.filter((k) => BACKUP_RE.test(k)).sort();
  return valid.at(-1) ?? null;
}

/** 本機只保留最新 keep 份備份，回傳要刪除的檔名。 */
export function backupsToPrune(files: string[], keep: number): string[] {
  const valid = files.filter((f) => BACKUP_RE.test(`${DB_PREFIX}${f}`)).sort();
  return valid.slice(0, Math.max(0, valid.length - keep));
}

export interface CutoutIndex {
  players: Record<string, string>;
  generated?: string[];
  meta: { fetchedAt?: string; [k: string]: unknown };
  [k: string]: unknown;
}

/**
 * 把 Mac 產生的教練去背照合併進主機的索引：主機已有、且不是本機產生的（官網版本）不覆蓋；
 * 其餘新增或更新，並記進 generated（之後官網有照片時 sync:cutouts 會覆蓋並移出清單）。
 */
export function mergeCutouts(
  host: CutoutIndex,
  incoming: Record<string, string>,
  now: Date,
): { index: CutoutIndex; added: string[]; skipped: string[] } {
  const generated = new Set(host.generated ?? []);
  const players = { ...host.players };
  const added: string[] = [];
  const skipped: string[] = [];
  for (const [id, file] of Object.entries(incoming)) {
    if (players[id] && !generated.has(id)) {
      skipped.push(id);
      continue;
    }
    if (players[id] !== file || !generated.has(id)) added.push(id);
    players[id] = file;
    generated.add(id);
  }
  const index: CutoutIndex = {
    ...host,
    players,
    generated: [...generated].sort(),
    // fetchedAt 是去背照網址的版本參數，有更新時才換，瀏覽器才會抓新圖。
    meta: added.length ? { ...host.meta, fetchedAt: now.toISOString() } : host.meta,
  };
  return { index, added, skipped };
}

export function bucketFromEnv(env: NodeJS.ProcessEnv = process.env): string | null {
  const b = env.LOLAS_S3_BUCKET?.trim();
  return b ? b.replace(/^s3:\/\//, "").replace(/\/+$/, "") : null;
}

export interface CliResult {
  ok: boolean;
  code: number | null;
  stdout: string;
  stderr: string;
}

/** 執行 `aws` 指令；找不到指令或失敗時回傳錯誤，不丟例外。 */
/** 依環境變數加上 R2 端點與設定檔參數（R2 的區域固定填 auto）。 */
export function storageArgs(env: NodeJS.ProcessEnv = process.env): string[] {
  const out: string[] = [];
  const endpoint = env.LOLAS_S3_ENDPOINT?.trim();
  if (endpoint) out.push("--endpoint-url", endpoint, "--region", "auto");
  const profile = env.LOLAS_S3_PROFILE?.trim();
  if (profile) out.push("--profile", profile);
  return out;
}

export function aws(args: string[], env: NodeJS.ProcessEnv = process.env): CliResult {
  const r = spawnSync("aws", [...args, ...storageArgs(env)], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error)
    return { ok: false, code: null, stdout: "", stderr: `無法執行 aws 指令：${r.error.message}` };
  return { ok: r.status === 0, code: r.status, stdout: r.stdout, stderr: r.stderr.trim() };
}

/** 列出某個前綴下的所有 key。 */
export function listKeys(
  bucket: string,
  prefix: string,
): { ok: true; keys: string[] } | { ok: false; error: string } {
  const r = aws([
    "s3api",
    "list-objects-v2",
    "--bucket",
    bucket,
    "--prefix",
    prefix,
    "--query",
    "Contents[].Key",
    "--output",
    "json",
  ]);
  if (!r.ok) return { ok: false, error: r.stderr || `aws 結束代碼 ${r.code}` };
  const parsed = JSON.parse(r.stdout || "null") as string[] | null;
  return { ok: true, keys: parsed ?? [] };
}
