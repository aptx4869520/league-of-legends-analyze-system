import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  cfPolicyConfigFromEnv,
  syncAccessPolicy,
  type CfPolicyDeps,
  type SyncResult,
} from "@/server/providers/cloudflare/access-policy";
import { accessMode, loadAccess, type AccessConfig, type AccessMode } from "./access";

/**
 * 在網站內管理名單（雲端部署 1-2，使用者 2026-11-30）：新增、改角色、移除，寫回 data/access.json，
 * 再同步到 Cloudflare Access 政策（有設定 CF_* 環境變數時）。本機 Tailscale 模式只寫檔、不同步。
 */

const ACCESS_FILE = path.join(process.cwd(), "data", "access.json");
const SYNC_FILE = path.join(process.cwd(), "data", "cache", "access-sync.json");

export type MemberRole = "owner" | "friend";
export type StoreResult = { ok: true; config: AccessConfig } | { ok: false; error: string };

const LOGIN_RE = /^[^\s@]+@[^\s@]+$/;

export function normalizeLogin(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return v.length <= 254 && LOGIN_RE.test(v) ? v : null;
}

/** 新增或更新一位成員（同一個帳號再存一次就是改名稱或角色）。 */
export function upsertMember(
  config: AccessConfig,
  input: { login: string; name?: string; role: MemberRole },
  mode: AccessMode = accessMode(),
): StoreResult {
  const login = normalizeLogin(input.login);
  if (!login) return { ok: false, error: "請輸入 email（例如 friend@gmail.com）" };
  const name = input.name?.trim().slice(0, 40) || undefined;
  const owners = config.owners.filter((o) => o !== login);
  const friends = config.friends.filter((f) => f.login !== login);
  if (input.role === "owner") owners.push(login);
  else friends.push({ login, name });
  if (mode === "cloudflare" && owners.length === 0)
    return { ok: false, error: "至少要保留一位擁有者，否則沒有人能管理名單" };
  return { ok: true, config: { owners, friends } };
}

export function removeMember(
  config: AccessConfig,
  rawLogin: string,
  mode: AccessMode = accessMode(),
): StoreResult {
  const login = normalizeLogin(rawLogin);
  if (!login) return { ok: false, error: "帳號格式不對" };
  const owners = config.owners.filter((o) => o !== login);
  const friends = config.friends.filter((f) => f.login !== login);
  if (owners.length === config.owners.length && friends.length === config.friends.length)
    return { ok: false, error: "名單裡沒有這個帳號" };
  if (mode === "cloudflare" && owners.length === 0)
    return { ok: false, error: "至少要保留一位擁有者，否則沒有人能管理名單" };
  return { ok: true, config: { owners, friends } };
}

/** 所有可登入的帳號（擁有者＋朋友），給 Cloudflare 政策用。 */
export function allowedLogins(config: AccessConfig): string[] {
  return [...new Set([...config.owners, ...config.friends.map((f) => f.login)])];
}

/** 原子寫入（先寫暫存檔再改名，避免寫到一半被讀到），權限 600：檔案含朋友的 email。 */
export function writeAccess(config: AccessConfig, file = ACCESS_FILE) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const data = {
    owners: config.owners,
    friends: config.friends.map((f) =>
      f.name ? { login: f.login, name: f.name } : { login: f.login },
    ),
  };
  writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
}

export interface SyncStatus {
  at: string;
  ok: boolean;
  count?: number;
  error?: string;
}

/** 這台主機有沒有設定 Cloudflare 名單同步（給頁面判斷要不要顯示同步按鈕；頁面不直接碰 adapter）。 */
export function cloudSyncConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return cfPolicyConfigFromEnv(env) !== null;
}

export function readSyncStatus(file = SYNC_FILE): SyncStatus | null {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SyncStatus;
  } catch {
    return null;
  }
}

/** 同步目前名單到 Cloudflare；沒有設定 CF_* 時回傳 null（本機模式）。結果記到 data/cache/access-sync.json。 */
export async function syncCurrentAccess(
  deps: CfPolicyDeps & {
    env?: NodeJS.ProcessEnv;
    file?: string;
    statusFile?: string;
    now?: () => Date;
  } = {},
): Promise<SyncResult | null> {
  const cfg = cfPolicyConfigFromEnv(deps.env);
  if (!cfg) return null;
  const result = await syncAccessPolicy(allowedLogins(loadAccess(deps.file)), cfg, deps);
  const status: SyncStatus = {
    at: (deps.now?.() ?? new Date()).toISOString(),
    ok: result.ok,
    ...(result.ok ? { count: result.count } : { error: result.error }),
  };
  try {
    const f = deps.statusFile ?? SYNC_FILE;
    mkdirSync(path.dirname(f), { recursive: true });
    writeFileSync(f, JSON.stringify(status));
  } catch {
    // 記錄失敗不影響同步結果。
  }
  return result;
}
