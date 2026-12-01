import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isLocalHost } from "@/server/services/settings/api-key-service";
import { INVITE_HEADER, parseInviteHeader } from "./invites";

/**
 * 給少數朋友唯讀使用（ADR-267）：網站只聽 127.0.0.1，外部只能經由 `tailscale serve` 進來，
 * 由它附上的 `Tailscale-User-Login` 判斷是誰；名單在 data/access.json（不進 git，含朋友 email）。
 * 雲端主機（ACCESS_MODE=cloudflare）改由 Cloudflare Access 登入，見 cf-access.ts 與 src/proxy.ts。
 */

/** guest：雲端模式下已通過 Cloudflare 登入（email 驗證）但不在名單上的訪客，權限同朋友（唯讀）。 */
export type Role = "owner" | "friend" | "guest" | "denied";

export interface AccessConfig {
  /** 擁有者的 Tailscale 登入帳號（小寫）。直接在本機開的不需要列。 */
  owners: string[];
  friends: Array<{ login: string; name?: string }>;
}

export interface Identity {
  role: Role;
  /** Tailscale 登入帳號；本機直接開的為 null。 */
  login: string | null;
  name: string | null;
  via: "local" | "tailscale" | "cloudflare" | "invite" | "unknown";
}

interface HeaderSource {
  get(name: string): string | null;
}

const ACCESS_FILE = path.join(process.cwd(), "data", "access.json");
const SEEN_FILE = path.join(process.cwd(), "data", "cache", "access-seen.json");
const EMPTY: AccessConfig = { owners: [], friends: [] };

/** 讀名單：依修改時間快取，改檔立即生效；沒有檔案或格式不對時沒有任何遠端身分可進（本機擁有者仍可用）。 */
let cached: { mtime: number; config: AccessConfig } | null = null;
export function loadAccess(file = ACCESS_FILE): AccessConfig {
  try {
    const mtime = statSync(file).mtimeMs;
    if (cached && cached.mtime === mtime) return cached.config;
    cached = { mtime, config: parseAccess(JSON.parse(readFileSync(file, "utf8"))) };
    return cached.config;
  } catch {
    cached = null;
    return EMPTY;
  }
}

export function parseAccess(raw: unknown): AccessConfig {
  const o = (raw ?? {}) as Record<string, unknown>;
  const login = (v: unknown) => (typeof v === "string" ? v.trim().toLowerCase() : "");
  const owners = Array.isArray(o.owners) ? o.owners.map(login).filter(Boolean) : [];
  const friends = Array.isArray(o.friends)
    ? o.friends
        .map((f) => {
          const x = (typeof f === "string" ? { login: f } : (f ?? {})) as Record<string, unknown>;
          return {
            login: login(x.login),
            name: typeof x.name === "string" && x.name.trim() ? x.name.trim() : undefined,
          };
        })
        .filter((f) => f.login && !owners.includes(f.login))
    : [];
  return { owners, friends };
}

const LOOPBACK = new Set(["::1", "127.0.0.1", "::ffff:127.0.0.1"]);

/**
 * 身分來源（雲端部署，使用者 2026-11-30）：`tailscale`（預設，本機與 Tailscale）或 `cloudflare`
 * （雲端主機，Cloudflare Access 登入；Proxy 驗簽通過後才把 email 放進 `VERIFIED_EMAIL_HEADER`）。
 */
export type AccessMode = "tailscale" | "cloudflare";
export function accessMode(env: NodeJS.ProcessEnv = process.env): AccessMode {
  return env.ACCESS_MODE?.trim() === "cloudflare" ? "cloudflare" : "tailscale";
}
/** Proxy 驗簽通過後設定的內部標頭；外部送進來的同名標頭一律先刪掉，所以不能偽造。 */
export const VERIFIED_EMAIL_HEADER = "x-lolas-verified-email";

/**
 * 訪客模式（使用者 2026-12-01，給面試官不用等人轉驗證碼）：雲端模式且 `ACCESS_GUESTS=1` 時，
 * 通過 Cloudflare 登入但不在名單上的 email 以訪客（唯讀）進入；Cloudflare 那邊要另外有一條允許任何 email 的政策。
 * 關閉：拿掉那條政策（立即生效）或拿掉這個環境變數。
 */
export function guestsAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.ACCESS_GUESTS?.trim() === "1";
}

function roleOf(login: string, config: AccessConfig): Role {
  if (config.owners.includes(login)) return "owner";
  return config.friends.some((f) => f.login === login) ? "friend" : "denied";
}

/**
 * 判斷這個請求是誰。有 Tailscale 身分就照名單；沒有身分時，只有「直接在本機開」（x-forwarded-for 是本機、
 * Host 是 localhost；Next 會自動補 x-forwarded-for）才算擁有者。經過代理卻沒有身分的（tagged 裝置、Funnel）一律拒絕。
 */
export function resolveIdentity(
  h: HeaderSource,
  config: AccessConfig = loadAccess(),
  mode: AccessMode = accessMode(),
  guests: boolean = guestsAllowed(),
): Identity {
  if (mode === "cloudflare") {
    // 雲端：只認 Proxy 驗簽後放的 email；沒有就是沒登入。沒有「本機開就是擁有者」。
    const email = h.get(VERIFIED_EMAIL_HEADER)?.trim().toLowerCase() || null;
    if (!email) {
      // 邀請連結（invites.ts）：Proxy 驗過 cookie 才會放這個標頭，以訪客身分唯讀。
      const invite = parseInviteHeader(h.get(INVITE_HEADER));
      if (invite)
        return { role: "guest", login: `invite:${invite.id}`, name: invite.label, via: "invite" };
      return { role: "denied", login: null, name: null, via: "unknown" };
    }
    const listed = roleOf(email, config);
    const role = listed === "denied" && guests ? "guest" : listed;
    const name = config.friends.find((f) => f.login === email)?.name ?? null;
    return { role, login: email, name, via: "cloudflare" };
  }
  const login = h.get("tailscale-user-login")?.trim().toLowerCase() || null;
  if (login) {
    const name = h.get("tailscale-user-name");
    if (config.owners.includes(login)) return { role: "owner", login, name, via: "tailscale" };
    const friend = config.friends.find((f) => f.login === login);
    if (friend) return { role: "friend", login, name: friend.name ?? name, via: "tailscale" };
    return { role: "denied", login, name, via: "tailscale" };
  }
  const forwarded = (h.get("x-forwarded-for") ?? "").split(",").map((s) => s.trim());
  const local = forwarded.length === 1 && LOOPBACK.has(forwarded[0]) && isLocalHost(h.get("host"));
  return local
    ? { role: "owner", login: null, name: null, via: "local" }
    : { role: "denied", login: null, name: null, via: "unknown" };
}

/** 朋友與訪客不能進的分頁（ADR-267：只有擁有者能看 API key 與管理頁）。 */
const OWNER_ONLY_PAGES = ["/settings", "/admin"];
/** 朋友不能呼叫的 API（會寫入你電腦的）。其他 POST 是唯讀計算（分析、預測、Comps）。 */
const OWNER_ONLY_API = ["/api/v1/draft/captures"];

const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`);

export interface AccessRequest {
  path: string;
  method: string;
  headers: HeaderSource;
}

export type AccessDecision =
  { allowed: true; identity: Identity } | { allowed: false; identity: Identity; reason: string };

export function decideAccess(req: AccessRequest, config?: AccessConfig): AccessDecision {
  const identity = resolveIdentity(req.headers, config);
  if (identity.role === "owner") return { allowed: true, identity };
  if (identity.role === "denied")
    return {
      allowed: false,
      identity,
      reason: identity.login
        ? "這個帳號沒有使用權限"
        : accessMode() === "cloudflare"
          ? "請先登入"
          : "只能經由 Tailscale 使用",
    };
  if (OWNER_ONLY_PAGES.some((p) => under(req.path, p)))
    return { allowed: false, identity, reason: "這一頁只有擁有者能看" };
  // Server Action 都是寫入（Tier、系列賽紀錄、BP 操作、金鑰）。
  if (req.method !== "GET" && req.method !== "HEAD" && req.headers.get("next-action"))
    return { allowed: false, identity, reason: "只有擁有者可以修改" };
  if (OWNER_ONLY_API.some((p) => under(req.path, p)) && req.method !== "GET")
    return { allowed: false, identity, reason: "只有擁有者可以存畫面" };
  return { allowed: true, identity };
}

/** 寫入動作的第二道檢查：不是擁有者就丟錯（Server Action 可被直接 POST，不能只靠 Proxy）。 */
export async function requireOwner(): Promise<Identity> {
  const { headers } = await import("next/headers");
  const identity = resolveIdentity(await headers());
  if (identity.role !== "owner") throw new Error("只有擁有者可以修改");
  return identity;
}

export async function currentIdentity(): Promise<Identity> {
  const { headers } = await import("next/headers");
  return resolveIdentity(await headers());
}

// ── 誰在線 ──────────────────────────────────────────────

export interface SeenEntry {
  key: string;
  login: string | null;
  name: string | null;
  role: Role;
  lastSeen: number;
  lastPage: string | null;
  /** 上線次數：距離上次活動超過 VISIT_GAP_MS 再回來算新的一次（2026-12-01 前的舊紀錄從 1 起算）。 */
  visits?: number;
}

/** 間隔多久算新的一次上線（使用者 2026-12-01「新增上線次數」）。 */
export const VISIT_GAP_MS = 30 * 60_000;
const FLUSH_MS = 15_000;
let seen: Record<string, SeenEntry> | null = null;
let lastFlush = 0;

export function readSeen(file = SEEN_FILE): Record<string, SeenEntry> {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as Record<string, SeenEntry>;
  } catch {
    return {};
  }
}

/** 記一筆使用紀錄；最多每 15 秒寫一次檔（管理頁讀檔，不依賴 Proxy 的記憶體）。 */
export function recordSeen(identity: Identity, page: string | null, now = Date.now()) {
  if (identity.role === "denied") return;
  seen ??= readSeen();
  const key = identity.login ?? "local";
  const prev = seen[key];
  const newVisit = !prev || now - prev.lastSeen > VISIT_GAP_MS;
  seen[key] = {
    key,
    login: identity.login,
    name: identity.name,
    role: identity.role,
    lastSeen: now,
    lastPage: page ?? prev?.lastPage ?? null,
    visits: (prev?.visits ?? (prev ? 1 : 0)) + (newVisit ? 1 : 0),
  };
  const pageChanged = !!page && prev?.lastPage !== page;
  if (now - lastFlush < FLUSH_MS && !pageChanged && !newVisit) return;
  lastFlush = now;
  try {
    mkdirSync(path.dirname(SEEN_FILE), { recursive: true });
    writeFileSync(SEEN_FILE, JSON.stringify(seen, null, 1));
  } catch {
    // 寫不進去不影響使用。
  }
}

/** 是不是在看某一頁（不是 API、圖片、靜態檔）。 */
export function pageOf(pathname: string): string | null {
  if (pathname.startsWith("/api/") || pathname.startsWith("/ddragon/")) return null;
  if (/\.[a-z0-9]+$/i.test(pathname)) return null;
  return pathname;
}
