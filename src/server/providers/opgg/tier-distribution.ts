/**
 * OP.GG 段位分布（ADR-394）：`op.gg/lol/statistics/tiers?region=…` 頁面內嵌的 `groupByTierData`。
 * 公開網頁擷取，不是官方或授權 API（個人非商用，控制頻率並快取）；Riot 沒有公開段位分布。
 * 頁面格式（2026-11-11 實測）：Next.js RSC 字串裡有 `"groupByTierData":{"CHALLENGER":[{"tier","division","player",…}],…}`，
 * 逐級（IV–I）的玩家數；不帶 region 時預設北美，沒有「全部伺服器」的參數，合計由我們自己加總。
 */
import { matchBrace, OpggBlockedError, type FetchLike } from "./pro-gamers";

export interface TierCount {
  /** 小寫段位 id（iron…challenger）。 */
  tier: string;
  /** 1–4；大師以上固定 1。 */
  division: number;
  players: number;
}

export const opggTierUrl = (region: string) =>
  `https://op.gg/lol/statistics/tiers?region=${encodeURIComponent(region)}`;

export async function fetchTierDistribution(
  region: string,
  fetchImpl: FetchLike = fetch,
): Promise<TierCount[]> {
  const res = await fetchImpl(opggTierUrl(region), {
    headers: { "User-Agent": "Mozilla/5.0 (personal non-commercial research)" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new OpggBlockedError(res.status);
  const rows = parseTierDistribution(await res.text());
  // 人機驗證頁或改版後沒有資料：當作被擋，不嘗試繞過。
  if (rows.length === 0) throw new OpggBlockedError(res.status);
  return rows;
}

export function parseTierDistribution(html: string): TierCount[] {
  const s = html.replaceAll('\\"', '"');
  const key = '"groupByTierData":';
  const at = s.indexOf(key);
  if (at === -1) return [];
  const start = at + key.length;
  const end = matchBrace(s, start);
  if (end === -1) return [];
  let data: Record<string, Array<{ tier?: string; division?: number; player?: number }>>;
  try {
    data = JSON.parse(s.slice(start, end + 1));
  } catch {
    return [];
  }
  return Object.values(data)
    .flat()
    .filter((r) => typeof r.tier === "string" && typeof r.player === "number")
    .map((r) => ({
      tier: r.tier!.toLowerCase(),
      division: typeof r.division === "number" ? r.division : 1,
      players: r.player!,
    }));
}
