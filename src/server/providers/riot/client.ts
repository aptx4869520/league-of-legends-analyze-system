import type { RiotPlatform } from "@/lib/config/riot";

/**
 * Riot API 最小 client（F-01 起點）。金鑰一律由呼叫端傳入；本檔不讀環境變數或檔案。
 * 錯誤訊息只描述狀態碼，不包含金鑰或回應內容。
 */
export interface RiotCheckResult {
  ok: boolean;
  status: number | null;
  message: string;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const TIMEOUT_MS = 8000;

/** 以平台狀態端點驗證金鑰（只需合法金鑰、不涉及玩家資料）。 */
export async function checkRiotKey(
  key: string,
  platform: RiotPlatform,
  fetchImpl: FetchLike = fetch,
): Promise<RiotCheckResult> {
  const url = `https://${platform}.api.riotgames.com/lol/status/v4/platform-data`;
  try {
    const res = await fetchImpl(url, {
      headers: { "X-Riot-Token": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    return { ok: res.ok, status: res.status, message: describeStatus(res.status, res.headers) };
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return {
      ok: false,
      status: null,
      message: timeout ? "連線逾時，請確認網路後再試" : "無法連線到 Riot API，請確認網路或防火牆",
    };
  }
}

export function describeStatus(status: number, headers?: Headers): string {
  switch (status) {
    case 200:
      return "金鑰有效";
    case 400:
      return "請求格式錯誤（400）";
    case 401:
      return "未提供金鑰或格式不符（401）";
    case 403:
      return "金鑰無效或已過期（403）；開發用金鑰每 24 小時需到 Riot 開發者網站重新產生";
    case 429: {
      const retry = headers?.get("retry-after");
      return `請求過於頻繁（429）${retry ? `，請 ${retry} 秒後再試` : ""}`;
    }
    default:
      return status >= 500 ? `Riot 伺服器暫時異常（${status}）` : `未預期的回應（${status}）`;
  }
}
