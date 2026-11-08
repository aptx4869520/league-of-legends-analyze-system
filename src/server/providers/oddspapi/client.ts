/**
 * OddsPapi 博彩賠率聚合（ADR-051，ADR-020 個人非商用）：需要使用者自行申請的 API key（`.env.local` 的
 * `ODDSPAPI_KEY`，不進版控、不寫進任何紀錄）；免費方案每月 250 次請求。2026-11-04 實測：
 * - `GET /v4/fixtures?sportId=18`（英雄聯盟）列出場次，含兩隊名稱、簡稱與開賽時間；
 * - `GET /v4/odds?fixtureId=…&bookmakers=pinnacle` 取單一博彩公司的賠率；不加 bookmakers 會回傳 180 多家、
 *   約 14MB，一定要篩選。系列賽勝負盤的市場 ID 是 181（outcome 181＝participant1、182＝participant2）。
 * 只負責取得與解析；快取、額度控管與對應由 service 處理。錯誤訊息不得帶出請求網址（含 key）。
 */
import { z } from "zod";

export const ODDSPAPI_API = "https://api.oddspapi.io/v4";
/** OddsPapi 的英雄聯盟 sportId。 */
export const LOL_SPORT_ID = "18";
/** 系列賽勝負盤（整場 moneyline）的市場與兩個 outcome ID。 */
const MATCH_WINNER = { market: "181", outcomes: ["181", "182"] } as const;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface OddsFixture {
  fixtureId: string;
  tournament: string | null;
  /** 開賽時間（ISO）。 */
  startTime: string;
  teams: [OddsTeam, OddsTeam];
}

export interface OddsTeam {
  name: string;
  abbr: string | null;
}

export interface MatchWinnerOdds {
  bookmaker: string;
  /** 兩隊的十進位賠率，順序同 fixture 的 participant1、participant2。 */
  prices: [number, number];
  /** 博彩公司最後更新時間。 */
  changedAt: string | null;
  /** 博彩公司的賽事頁（例如 pinnacle.com 上的這場）。 */
  url: string | null;
}

const fixture = z.object({
  fixtureId: z.string(),
  tournamentName: z.string().nullish(),
  startTime: z.string(),
  participant1Name: z.string(),
  participant1Abbr: z.string().nullish(),
  participant2Name: z.string(),
  participant2Abbr: z.string().nullish(),
});

const player = z.object({
  active: z.boolean().nullish(),
  price: z.number().nullish(),
  changedAt: z.string().nullish(),
});
const oddsResponse = z.object({
  fixtureId: z.string(),
  bookmakerOdds: z.record(
    z.string(),
    z.object({
      fixturePath: z.string().nullish(),
      suspended: z.boolean().nullish(),
      markets: z
        .record(
          z.string(),
          z.object({
            outcomes: z.record(z.string(), z.object({ players: z.record(z.string(), player) })),
          }),
        )
        .nullish(),
    }),
  ),
});

async function getJson(path: string, params: Record<string, string>, key: string, f: FetchLike) {
  const q = new URLSearchParams({ ...params, apiKey: key });
  let res: Response;
  try {
    res = await f(`${ODDSPAPI_API}/${path}?${q}`, { signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    // 只回報錯誤種類，不帶出含 key 的網址。
    throw new Error(`OddsPapi 連線失敗（${(e as Error).name}）`);
  }
  if (!res.ok) throw new Error(`OddsPapi HTTP ${res.status}`);
  return res.json();
}

export function parseFixtures(raw: unknown): OddsFixture[] {
  const r = z.array(z.unknown()).safeParse(raw);
  if (!r.success) throw new Error("OddsPapi 賽程格式不符");
  return r.data.flatMap((x) => {
    const f = fixture.safeParse(x);
    if (!f.success) return [];
    const v = f.data;
    return [
      {
        fixtureId: v.fixtureId,
        tournament: v.tournamentName ?? null,
        startTime: new Date(v.startTime).toISOString(),
        teams: [
          { name: v.participant1Name, abbr: v.participant1Abbr ?? null },
          { name: v.participant2Name, abbr: v.participant2Abbr ?? null },
        ],
      },
    ];
  });
}

/** 取出指定博彩公司的系列賽勝負盤；沒有、已暫停或價格不完整時回傳 null。 */
export function parseMatchWinner(raw: unknown, bookmaker: string): MatchWinnerOdds | null {
  const r = oddsResponse.safeParse(raw);
  if (!r.success) throw new Error("OddsPapi 賠率格式不符");
  const book = r.data.bookmakerOdds[bookmaker];
  const market = book?.markets?.[MATCH_WINNER.market];
  if (!book || book.suspended || !market) return null;
  const pick = (id: string) => market.outcomes[id]?.players["0"];
  const [a, b] = MATCH_WINNER.outcomes.map(pick);
  if (!a?.price || !b?.price || a.price <= 1 || b.price <= 1) return null;
  const changed = [a.changedAt, b.changedAt]
    .filter((x): x is string => !!x)
    .sort()
    .at(-1);
  return {
    bookmaker,
    prices: [a.price, b.price],
    changedAt: changed ?? null,
    url: book.fixturePath ?? null,
  };
}

/** 英雄聯盟有賠率的場次（from、to 為 YYYY-MM-DD）。一次請求。 */
export async function fetchFixtures(
  range: { from: string; to: string },
  key: string,
  fetchImpl: FetchLike = fetch,
): Promise<OddsFixture[]> {
  return parseFixtures(
    await getJson(
      "fixtures",
      { sportId: LOL_SPORT_ID, from: range.from, to: range.to, hasOdds: "true" },
      key,
      fetchImpl,
    ),
  );
}

/** 單場的系列賽勝負盤（只取一家博彩公司，回應較小）。一次請求。 */
export async function fetchMatchWinner(
  fixtureId: string,
  bookmaker: string,
  key: string,
  fetchImpl: FetchLike = fetch,
): Promise<MatchWinnerOdds | null> {
  return parseMatchWinner(
    await getJson(
      "odds",
      { fixtureId, bookmakers: bookmaker, oddsFormat: "decimal" },
      key,
      fetchImpl,
    ),
    bookmaker,
  );
}
