/**
 * 嗶哩嗶哩電競「賽事預測」（ADR-045，ADR-020 個人非商用）：網站賽事頁使用的公開查詢，
 * **非公開文件化，不是授權的 API**；不需登入、不需金鑰（2026-11-04 實測）。
 * 只列出仍可預測（尚未開賽）的場次，賠率為 B 站硬幣玩法的倍數（含平台抽成），只能當參考。
 * 只負責取得與解析，不碰資料庫；快取與對應本機賽事由 service 處理。
 */
import { z } from "zod";

export const BILIBILI_API = "https://api.bilibili.com";
/** 英雄聯盟在賽季資料的 game_type（王者榮耀等其他項目為 0 或其他值）。 */
const LOL_GAME_TYPE = 1;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface BilibiliGuess {
  /** B 站賽事 ID。 */
  contestId: number;
  season: string;
  stage: string | null;
  /** 開賽時間（ISO）。 */
  startTime: string;
  /** 主客隊簡稱（例如 GEN、LYON）與 Logo。 */
  teams: [BilibiliTeam, BilibiliTeam];
  /** 勝負題目，例如「GEN vs LYON 的胜者是？」。 */
  question: string;
  /** 兩隊的賠率倍數，順序同 teams。 */
  odds: [number, number];
}

export interface BilibiliTeam {
  code: string;
  name: string;
  logo: string | null;
}

const team = z.object({
  id: z.number(),
  title: z.string(),
  sub_title: z.string().nullish(),
  logo: z.string().nullish(),
});
const contest = z.object({
  id: z.number(),
  game_stage: z.string().nullish(),
  stime: z.number(),
  home_team: team,
  away_team: team,
  season: z.object({ title: z.string(), game_type: z.number().nullish() }),
});
const question = z.object({
  title: z.string(),
  details: z.array(
    z.object({ team_id: z.number().nullish(), option: z.string(), odds: z.number() }),
  ),
});
const response = z.object({
  code: z.number(),
  message: z.string().nullish(),
  data: z
    .object({
      list: z.array(z.object({ contest, questions: z.array(question).nullish() })).nullish(),
      page: z.object({ total: z.number() }).nullish(),
    })
    .nullish(),
});

const logoUrl = (path: string | null | undefined) =>
  !path ? null : path.startsWith("http") ? path : `https://i0.hdslb.com${path}`;

/** 解析預測清單：只留英雄聯盟、有兩隊勝負題目的場次。 */
export function parseGuesses(raw: unknown): BilibiliGuess[] {
  const r = response.safeParse(raw);
  if (!r.success) throw new Error("嗶哩嗶哩回應格式不符");
  if (r.data.code !== 0) throw new Error(`嗶哩嗶哩錯誤 ${r.data.code}：${r.data.message ?? ""}`);
  const out: BilibiliGuess[] = [];
  for (const item of r.data.data?.list ?? []) {
    const c = item.contest;
    if (c.season.game_type !== LOL_GAME_TYPE) continue;
    const ids = [c.home_team.id, c.away_team.id];
    // 題目是「A vs B 的勝者」：兩個選項分別對應主客隊（依 team_id，沒有時依選項名稱）。
    const q = (item.questions ?? []).find(
      (x) =>
        x.details.length === 2 &&
        x.details.every(
          (d, i) =>
            (d.team_id != null && ids.includes(d.team_id)) ||
            d.option === [c.home_team.title, c.away_team.title][i],
        ),
    );
    if (!q) continue;
    const oddsFor = (id: number, title: string) =>
      q.details.find((d) => d.team_id === id || d.option === title)?.odds ?? NaN;
    const odds: [number, number] = [
      oddsFor(c.home_team.id, c.home_team.title),
      oddsFor(c.away_team.id, c.away_team.title),
    ];
    if (!odds.every((o) => o > 1)) continue;
    const toTeam = (t: z.infer<typeof team>): BilibiliTeam => ({
      code: t.title,
      name: t.sub_title || t.title,
      logo: logoUrl(t.logo),
    });
    out.push({
      contestId: c.id,
      season: c.season.title,
      stage: c.game_stage || null,
      startTime: new Date(c.stime * 1000).toISOString(),
      teams: [toTeam(c.home_team), toTeam(c.away_team)],
      question: q.title,
      odds,
    });
  }
  return out;
}

/** 仍可預測的英雄聯盟場次（最多讀 3 頁、每頁 50 筆）。 */
export async function fetchLolGuesses(fetchImpl: FetchLike = fetch): Promise<BilibiliGuess[]> {
  const all: BilibiliGuess[] = [];
  for (let pn = 1; pn <= 3; pn++) {
    const res = await fetchImpl(
      `${BILIBILI_API}/x/esports/guess/collection/question?pn=${pn}&ps=50`,
      { signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) throw new Error(`嗶哩嗶哩 HTTP ${res.status}`);
    const json = await res.json();
    all.push(...parseGuesses(json));
    const total = (json as { data?: { page?: { total?: number } } }).data?.page?.total ?? 0;
    if (pn * 50 >= total) break;
  }
  return all;
}
