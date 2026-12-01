/**
 * 邀請連結（使用者 2026-12-01「做有期限一天的邀請連結」）：給面試官點開就能看，不用收驗證碼。
 *
 * - 擁有者在 /settings/access 產生連結（附名稱，例如公司名），有效 24 小時，可隨時撤銷。
 * - 連結走另一個不經過 Cloudflare Access 的子網域（`INVITE_BASE_URL`，例如 https://demo.wardlight.dev）。
 * - 對方開 `/i/<token>` → Proxy 確認有效 → 發一個簽章 cookie（到期時間＝連結到期）→ 之後以訪客（唯讀）瀏覽。
 * - 每次請求都重新檢查簽章、到期與是否被撤銷，撤銷立即生效。
 * 連結本身就是憑證：外流時拿到的人都能看，直到過期或撤銷（DECISIONS 2026-12-01）。
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

export const INVITE_COOKIE = "lolas_invite";
/** Proxy 驗證 cookie 後放的內部標頭（外部送來的同名標頭一律先刪）。 */
export const INVITE_HEADER = "x-lolas-invite";
export const INVITE_TTL_MS = 24 * 60 * 60_000;
/** 過期超過 7 天的連結在下次產生時清掉（名單頁仍看得到最近的紀錄）。 */
const KEEP_EXPIRED_MS = 7 * 24 * 60 * 60_000;

export interface Invite {
  id: string;
  token: string;
  label: string;
  createdAt: string;
  expiresAt: string;
  revoked?: boolean;
  uses: number;
  lastUsedAt?: string;
}

const dir = (root = process.cwd()) => path.join(root, "data", "cache");
export const invitesFile = (root?: string) => path.join(dir(root), "invites.json");
const secretFile = (root?: string) => path.join(dir(root), "invite-secret");

/** 只在雲端模式、而且設了 https 的 `INVITE_BASE_URL` 時啟用。 */
export function inviteBaseUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  if (env.ACCESS_MODE?.trim() !== "cloudflare") return null;
  const v = env.INVITE_BASE_URL?.trim().replace(/\/+$/, "");
  return v && /^https:\/\/[a-z0-9.-]+$/i.test(v) ? v : null;
}

let cached: { file: string; mtime: number; list: Invite[] } | null = null;

export function readInvites(file = invitesFile()): Invite[] {
  try {
    const mtime = statSync(file).mtimeMs;
    if (cached && cached.file === file && cached.mtime === mtime) return cached.list;
    const raw = JSON.parse(readFileSync(file, "utf8")) as { invites?: Invite[] };
    const list = Array.isArray(raw.invites) ? raw.invites : [];
    cached = { file, mtime, list };
    return list;
  } catch {
    return [];
  }
}

/** 原子寫入，權限 600（含可直接登入的連結）。 */
export function writeInvites(list: Invite[], file = invitesFile()) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ invites: list }, null, 1)}\n`, { mode: 0o600 });
  renameSync(tmp, file);
  cached = null;
}

function secret(file = secretFile()): Buffer {
  if (existsSync(file)) {
    const v = readFileSync(file, "utf8").trim();
    if (v.length >= 64) return Buffer.from(v, "hex");
  }
  mkdirSync(path.dirname(file), { recursive: true });
  const v = randomBytes(32).toString("hex");
  writeFileSync(file, `${v}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  return Buffer.from(v, "hex");
}

export const isActive = (inv: Invite, now: number) =>
  !inv.revoked && Date.parse(inv.expiresAt) > now;

export function createInvite(
  label: string,
  now = Date.now(),
  file = invitesFile(),
): { ok: true; invite: Invite } | { ok: false; error: string } {
  const name = label.trim().slice(0, 40);
  if (!name) return { ok: false, error: "請輸入連結名稱（例如公司名）" };
  const invite: Invite = {
    id: randomBytes(6).toString("hex"),
    token: randomBytes(24).toString("base64url"),
    label: name,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    uses: 0,
  };
  const kept = readInvites(file).filter((i) => Date.parse(i.expiresAt) > now - KEEP_EXPIRED_MS);
  writeInvites([invite, ...kept], file);
  return { ok: true, invite };
}

export function revokeInvite(id: string, file = invitesFile()): boolean {
  const list = readInvites(file);
  if (!list.some((i) => i.id === id && !i.revoked)) return false;
  writeInvites(
    list.map((i) => (i.id === id ? { ...i, revoked: true } : i)),
    file,
  );
  return true;
}

/** 開連結：找到有效的邀請就記一次使用並回傳。 */
export function redeemInvite(token: string, now = Date.now(), file = invitesFile()): Invite | null {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const list = readInvites(file);
  const given = Buffer.from(token);
  const hit = list.find((i) => {
    const b = Buffer.from(i.token);
    return b.length === given.length && timingSafeEqual(b, given);
  });
  if (!hit || !isActive(hit, now)) return null;
  const used = { ...hit, uses: hit.uses + 1, lastUsedAt: new Date(now).toISOString() };
  writeInvites(
    list.map((i) => (i.id === hit.id ? used : i)),
    file,
  );
  return used;
}

function sign(payload: string, key: Buffer) {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/** cookie 值：`<id>.<到期毫秒>.<簽章>`。 */
export function sessionCookie(inv: Invite, key = secret()): string {
  const payload = `${inv.id}.${Date.parse(inv.expiresAt)}`;
  return `${payload}.${sign(payload, key)}`;
}

/** 驗證 cookie：簽章正確、未過期、邀請仍存在且未撤銷。 */
export function verifySession(
  value: string | undefined,
  now = Date.now(),
  opts: { key?: Buffer; file?: string } = {},
): Invite | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [id, exp, mac] = parts;
  const expected = Buffer.from(sign(`${id}.${exp}`, opts.key ?? secret()));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  if (!(Number(exp) > now)) return null;
  const inv = readInvites(opts.file).find((i) => i.id === id);
  return inv && isActive(inv, now) ? inv : null;
}

/** 內部標頭的值：`<id> <名稱（URI 編碼）>`。 */
export const inviteHeaderValue = (inv: Invite) => `${inv.id} ${encodeURIComponent(inv.label)}`;
export function parseInviteHeader(v: string | null): { id: string; label: string } | null {
  const m = v ? /^([0-9a-f]{12}) (.*)$/.exec(v) : null;
  if (!m) return null;
  try {
    return { id: m[1], label: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}
