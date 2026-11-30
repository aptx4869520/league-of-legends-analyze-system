/**
 * Cloudflare Access 名單同步（雲端部署 1-2，使用者 2026-11-30：「我有權可以管理登入者」）。
 *
 * 網站的名單（data/access.json）是唯一來源；存檔後把所有可登入的 email 寫進 Cloudflare Zero Trust 的
 * 一條可重複使用的 Access 政策（reusable policy），讓名單外的人在 Cloudflare 登入頁就被擋下。
 * 使用 PUT 整條覆寫（include 只放 email 規則），不做增量，避免兩邊名單漂移。
 *
 * 環境變數（只放在主機，不進 git）：
 * - CF_API_TOKEN：權限只要「Access: Apps and Policies Edit」
 * - CF_ACCOUNT_ID
 * - CF_ACCESS_POLICY_ID：套用在網站 Access 應用程式上的那條 reusable policy
 * 來源：Cloudflare API `PUT /accounts/{account_id}/access/policies/{policy_id}`；使用依據 personal-noncommercial（ADR-020）。
 */

export interface CfPolicyConfig {
  apiToken: string;
  accountId: string;
  policyId: string;
  /** 政策名稱（PUT 會覆寫，所以要一併送出）。 */
  policyName: string;
}

export interface CfPolicyDeps {
  fetch?: typeof fetch;
}

export type SyncResult = { ok: true; count: number } | { ok: false; error: string };

const API = "https://api.cloudflare.com/client/v4";
const DEFAULT_NAME = "lol-as allowlist";

export function cfPolicyConfigFromEnv(env: NodeJS.ProcessEnv = process.env): CfPolicyConfig | null {
  const apiToken = env.CF_API_TOKEN?.trim();
  const accountId = env.CF_ACCOUNT_ID?.trim();
  const policyId = env.CF_ACCESS_POLICY_ID?.trim();
  if (!apiToken || !accountId || !policyId) return null;
  return {
    apiToken,
    accountId,
    policyId,
    policyName: env.CF_ACCESS_POLICY_NAME?.trim() || DEFAULT_NAME,
  };
}

/** 把名單寫成 Cloudflare Access 政策。名單是空的時不送出（空的 include 會讓所有人都進不來，含擁有者）。 */
export async function syncAccessPolicy(
  emails: string[],
  cfg: CfPolicyConfig,
  deps: CfPolicyDeps = {},
): Promise<SyncResult> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))].sort();
  if (list.length === 0)
    return { ok: false, error: "名單是空的，未同步（避免擁有者也被擋在外面）" };
  const body = {
    name: cfg.policyName,
    decision: "allow",
    include: list.map((email) => ({ email: { email } })),
    exclude: [],
    require: [],
  };
  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(
      `${API}/accounts/${encodeURIComponent(cfg.accountId)}/access/policies/${encodeURIComponent(cfg.policyId)}`,
      {
        method: "PUT",
        headers: { Authorization: `Bearer ${cfg.apiToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      },
    );
  } catch {
    return { ok: false, error: "連不上 Cloudflare API" };
  }
  let json: { success?: boolean; errors?: Array<{ message?: string }> } = {};
  try {
    json = await res.json();
  } catch {
    // 非 JSON 回應時只看狀態碼。
  }
  if (res.ok && json.success !== false) return { ok: true, count: list.length };
  const msg = json.errors
    ?.map((e) => e.message)
    .filter(Boolean)
    .join("；");
  // 錯誤訊息不含 token（只取 Cloudflare 回傳的說明與狀態碼）。
  return { ok: false, error: `Cloudflare 回應 ${res.status}${msg ? `：${msg}` : ""}` };
}
