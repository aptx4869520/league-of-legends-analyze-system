/**
 * Cloudflare Access 登入驗證（雲端部署，使用者 2026-11-30 採方案 C，計畫見 docs/CLOUD_DEPLOY_PLAN.md）。
 *
 * 訪客先在 Cloudflare Access 登入頁用 email 驗證碼登入，Cloudflare 轉送請求時附上 `Cf-Access-Jwt-Assertion`
 * （RS256 簽章的 JWT）。這裡用你團隊的公鑰驗簽，並檢查發行者、受眾（應用程式 AUD）與有效時間，
 * 通過才取出 email。只信任驗簽通過的 JWT，不信任任何明文的 email 標頭（可被偽造）。
 *
 * 用 WebCrypto 驗簽，不需要額外套件；Next 的 Proxy 與 Node 都能執行。
 * 環境變數：CF_ACCESS_TEAM_DOMAIN（例如 https://yourteam.cloudflareaccess.com）、CF_ACCESS_AUD。
 */

export interface CfAccessConfig {
  /** 團隊網域，例如 https://yourteam.cloudflareaccess.com（不含結尾斜線）。 */
  teamDomain: string;
  /** Access 應用程式的 AUD 標籤。 */
  aud: string;
}

export interface CfAccessDeps {
  fetch?: typeof fetch;
  now?: () => number;
}

interface Jwk extends JsonWebKey {
  kid?: string;
}

export function cfAccessConfigFromEnv(env: NodeJS.ProcessEnv = process.env): CfAccessConfig | null {
  const teamDomain = env.CF_ACCESS_TEAM_DOMAIN?.trim().replace(/\/+$/, "");
  const aud = env.CF_ACCESS_AUD?.trim();
  return teamDomain && aud ? { teamDomain, aud } : null;
}

/** 公鑰快取：Cloudflare 會輪替金鑰，最多沿用 1 小時；遇到不認得的 kid 時立刻重抓一次。 */
const KEY_TTL_MS = 60 * 60_000;
let keyCache: { teamDomain: string; at: number; keys: Jwk[] } | null = null;

/** 測試用：清掉公鑰快取。 */
export function resetCfAccessKeyCache() {
  keyCache = null;
}

async function loadKeys(cfg: CfAccessConfig, deps: CfAccessDeps, force: boolean): Promise<Jwk[]> {
  const now = (deps.now ?? Date.now)();
  if (
    !force &&
    keyCache &&
    keyCache.teamDomain === cfg.teamDomain &&
    now - keyCache.at < KEY_TTL_MS
  )
    return keyCache.keys;
  const res = await (deps.fetch ?? fetch)(`${cfg.teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`取不到 Cloudflare Access 公鑰（HTTP ${res.status}）`);
  const body = (await res.json()) as { keys?: Jwk[] };
  const keys = body.keys ?? [];
  keyCache = { teamDomain: cfg.teamDomain, at: now, keys };
  return keys;
}

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(part))) as T;
}

export interface CfAccessResult {
  ok: boolean;
  email: string | null;
  /** 驗證失敗的原因（記錄用，不給訪客看）。 */
  reason?: string;
}

/** 驗證 Access JWT；通過時回傳小寫 email。 */
export async function verifyCfAccessJwt(
  token: string | null | undefined,
  cfg: CfAccessConfig,
  deps: CfAccessDeps = {},
): Promise<CfAccessResult> {
  if (!token) return { ok: false, email: null, reason: "沒有 Access 憑證" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, email: null, reason: "憑證格式不對" };
  let header: { alg?: string; kid?: string };
  let payload: {
    iss?: string;
    aud?: string | string[];
    exp?: number;
    nbf?: number;
    email?: string;
  };
  try {
    header = decodeJson(parts[0]);
    payload = decodeJson(parts[1]);
  } catch {
    return { ok: false, email: null, reason: "憑證無法解析" };
  }
  if (header.alg !== "RS256") return { ok: false, email: null, reason: "不支援的簽章演算法" };

  let keys = await loadKeys(cfg, deps, false);
  let jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk) {
    keys = await loadKeys(cfg, deps, true);
    jwk = keys.find((k) => k.kid === header.kid);
  }
  if (!jwk) return { ok: false, email: null, reason: "找不到對應的公鑰" };

  const key = await crypto.subtle.importKey(
    "jwk",
    { kty: jwk.kty, n: jwk.n, e: jwk.e },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    key,
    b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
  );
  if (!valid) return { ok: false, email: null, reason: "簽章不符" };

  const now = Math.floor((deps.now ?? Date.now)() / 1000);
  // 容許 60 秒時鐘誤差。
  if (typeof payload.exp !== "number" || payload.exp + 60 < now)
    return { ok: false, email: null, reason: "憑證已過期" };
  if (typeof payload.nbf === "number" && payload.nbf - 60 > now)
    return { ok: false, email: null, reason: "憑證尚未生效" };
  if (payload.iss !== cfg.teamDomain) return { ok: false, email: null, reason: "發行者不符" };
  const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!auds.includes(cfg.aud)) return { ok: false, email: null, reason: "受眾不符" };
  const email = payload.email?.trim().toLowerCase();
  if (!email) return { ok: false, email: null, reason: "憑證沒有 email" };
  return { ok: true, email };
}
