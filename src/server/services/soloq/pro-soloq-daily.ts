/**
 * 排行頁「每日戰況」（ADR-218）：職業選手近 1／3／7／14 天的單排，依隊伍分組，
 * 每位選手列出用過的英雄（依場數、勝場排序）與勝敗、KDA、對位、符文、GD@15；牌位旁顯示期間內的 LP 變化。
 * 本地與海外帳號都算（國際賽期間的海外單排也在內）；可依賽區、路線、國際賽事篩選。
 */
import path from "node:path";
import { getDatabase } from "@/server/db/client";
import {
  eventWindows,
  formScore,
  rankScore,
  teamFormScore,
  type EventWindow,
} from "@/lib/domain/pro-soloq";
import {
  ProSoloqRepository,
  type ProSoloqAccountRow,
  type ProSoloqGameDetail,
} from "@/server/repositories/pro-soloq-repository";
import { proSoloqEvents } from "./pro-soloq-service";
import { readLpHistory, type LpSnapshot } from "./pro-soloq-sync";

const DAY_MS = 86_400_000;
export const DAILY_PERIODS = [1, 3, 7, 14] as const;
export type DailyPeriod = (typeof DAILY_PERIODS)[number];
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

export interface DailyChampion {
  championId: string;
  games: number;
  wins: number;
  losses: number;
  /** （擊殺＋助攻）÷ 死亡；沒有 KDA 資料時為 null。 */
  kda: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  /** 最常遇到的對位英雄（最多 3 隻，多到少）。 */
  opponents: string[];
  /** 最常用的符文組合（基石＋副系，最多 2 組，多到少）。 */
  runes: Array<{ keystone: number; subStyle: number | null }>;
  /** 15 分鐘對位金差的平均；沒有時間軸資料時為 null。 */
  goldDiff15: number | null;
  /** 近況評分（0–100，`formScore`）。 */
  score: number | null;
}

export interface DailyPlayer {
  key: string;
  playerId: string | null;
  name: string;
  role: string | null;
  /** 牌位最高的帳號目前的牌位。 */
  tier: string | null;
  division: string | null;
  lp: number | null;
  /** 期間內的 LP 變化；那天的快照還沒累積或跨段位時為 null。 */
  lpDelta: number | null;
  games: number;
  wins: number;
  losses: number;
  kda: number | null;
  /** 期間內所有對局的近況評分（0–100，`formScore`）。 */
  score: number | null;
  champions: DailyChampion[];
}

export interface DailyTeam {
  gprTeamId: string;
  teamId: string | null;
  name: string;
  leagueSlug: string | null;
  games: number;
  wins: number;
  losses: number;
  /** 整隊近況評分（各選手評分依場數加權平均，`teamFormScore`）。 */
  score: number | null;
  players: DailyPlayer[];
}

export interface DailyBoard {
  teams: DailyTeam[];
  days: DailyPeriod;
  /** 期間起點（ISO）。 */
  since: string;
  syncedAt: string | null;
  /** LP 變化的比較基準日；沒有那天的快照時為 null。 */
  lpBaseDate: string | null;
  /** 有對到海外對局的國際賽（賽事篩選用）。 */
  events: EventWindow[];
  /** 今年的國際賽（賽區選單的國際賽選項，新到舊；使用者 2026-11-08：除了聯賽也要有國際賽）。 */
  internationals: EventWindow[];
}

const kdaOf = (k: number, d: number, a: number) => (k + a) / Math.max(1, d);
/** 有時間軸資料的對局的 GD@15 平均；都沒有時為 null。 */
const avgGd = (list: ProSoloqGameDetail[]) => {
  const gd = list.filter((g) => g.goldDiff15 !== null);
  return gd.length ? gd.reduce((s, g) => s + g.goldDiff15!, 0) / gd.length : null;
};
const top = <T>(values: T[], n: number) => {
  const count = new Map<T, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([v]) => v);
};

/** 大師以上 LP 連續累計可直接相減；其他段位只在同段同級時相減，跨段位不算。 */
function lpDelta(
  now: { tier: string | null; division: string | null; lp: number | null },
  before: { tier: string; division: string | null; lp: number } | undefined,
): number | null {
  if (!before || !now.tier || now.lp === null) return null;
  const apex = ["MASTER", "GRANDMASTER", "CHALLENGER"];
  if (apex.includes(now.tier) && apex.includes(before.tier)) return now.lp - before.lp;
  if (now.tier === before.tier && now.division === before.division) return now.lp - before.lp;
  return null;
}

export function proSoloqDaily(
  options: {
    days?: DailyPeriod;
    now?: Date;
    league?: string | null;
    role?: string | null;
    event?: string | null;
    /** 國際賽（例如 worlds:2026）：只列參加該屆的隊伍。 */
    competition?: string | null;
    /** 測試用：LP 快照；預設讀 data/cache/opgg/。 */
    lpHistory?: LpSnapshot[];
  } = {},
): DailyBoard {
  const days = options.days ?? 7;
  const now = options.now ?? new Date();
  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const repo = new ProSoloqRepository(getDatabase());
  // 用最後一次完整同步的名單，中途失敗的同步不會把名單蓋成只剩幾人（ADR-364）。
  const syncedAt = repo.latestCompleteListedAt();
  const empty: DailyBoard = {
    teams: [],
    days,
    since,
    syncedAt,
    lpBaseDate: null,
    events: [],
    internationals: [],
  };
  if (!syncedAt) return empty;
  const accounts = repo.accounts(syncedAt);
  const internationals = eventWindows(
    repo.internationalSeries(`${now.getUTCFullYear()}-01-01`),
  ).sort((a, b) => b.start.localeCompare(a.start));
  const competition = options.competition
    ? (internationals.find((w) => w.key === options.competition) ?? null)
    : null;

  // 國際賽事篩選：只看對到該屆的海外對局。
  const ev = proSoloqEvents(repo, accounts, now);
  const used = new Set(ev.tags.values());
  const events = ev.windows.filter((w) => used.has(w.key));
  let games = repo.gameDetails(since);
  if (options.event) {
    const key = options.event;
    games = games.filter((g) => ev.tags.get(`${g.matchId}|${g.puuid}`) === key);
  }
  const gamesBy = new Map<string, ProSoloqGameDetail[]>();
  for (const g of games) gamesBy.set(g.puuid, [...(gamesBy.get(g.puuid) ?? []), g]);

  // LP 變化的基準：N 天前（含）最近的一份快照；只累積到更近的日期時不算。
  const history =
    options.lpHistory ?? readLpHistory(path.join(process.cwd(), "data", "cache", "opgg"));
  const baseDay = new Date(now.getTime() - days * DAY_MS).toISOString().slice(0, 10);
  const base = [...history].reverse().find((s) => s.date <= baseDay) ?? null;

  const inScope = accounts.filter(
    (a) =>
      a.gprTeamId &&
      (!options.league || a.leagueSlug === options.league) &&
      (!options.competition || (!!a.teamId && !!competition?.teamIds.includes(a.teamId))) &&
      (!options.role || a.position === options.role),
  );
  // 隊伍 → 選手 → 帳號。
  const teams = new Map<string, Map<string, ProSoloqAccountRow[]>>();
  for (const a of inScope) {
    const players = teams.get(a.gprTeamId!) ?? new Map<string, ProSoloqAccountRow[]>();
    const key = a.playerId ?? a.playerName.toLowerCase();
    players.set(key, [...(players.get(key) ?? []), a]);
    teams.set(a.gprTeamId!, players);
  }

  const out: DailyTeam[] = [];
  for (const [gprTeamId, players] of teams) {
    const rows: DailyPlayer[] = [];
    for (const [key, list] of players) {
      const best = [...list].sort((a, b) => rankScore(b) - rankScore(a))[0];
      const mine = list.flatMap((a) => gamesBy.get(a.puuid) ?? []);
      // 賽事篩選時，該屆沒打的選手不列（不然整隊都是空列）。
      if (options.event && mine.length === 0) continue;
      const byChamp = new Map<string, ProSoloqGameDetail[]>();
      for (const g of mine) byChamp.set(g.championId, [...(byChamp.get(g.championId) ?? []), g]);
      const champions: DailyChampion[] = [...byChamp.entries()]
        .map(([championId, list]) => {
          const withKda = list.filter(
            (g) => g.kills !== null && g.deaths !== null && g.assists !== null,
          );
          const sum = (f: (g: ProSoloqGameDetail) => number) =>
            withKda.reduce((s, g) => s + f(g), 0);
          const wins = list.filter((g) => g.win).length;
          return {
            championId,
            games: list.length,
            wins,
            losses: list.length - wins,
            kda: withKda.length
              ? kdaOf(
                  sum((g) => g.kills!),
                  sum((g) => g.deaths!),
                  sum((g) => g.assists!),
                )
              : null,
            kills: withKda.length ? sum((g) => g.kills!) / withKda.length : null,
            deaths: withKda.length ? sum((g) => g.deaths!) / withKda.length : null,
            assists: withKda.length ? sum((g) => g.assists!) / withKda.length : null,
            opponents: top(
              list.flatMap((g) => g.opponentChampionId ?? []),
              3,
            ),
            runes: top(
              list.flatMap((g) => (g.keystone ? [`${g.keystone}|${g.subStyle ?? ""}`] : [])),
              2,
            ).map((k) => {
              const [keystone, sub] = k.split("|");
              return { keystone: Number(keystone), subStyle: sub ? Number(sub) : null };
            }),
            goldDiff15: avgGd(list),
          };
        })
        .map((c) => ({ ...c, score: formScore(c) }))
        .sort((a, b) => b.games - a.games || b.wins - a.wins);
      const wins = mine.filter((g) => g.win).length;
      const withKda = mine.filter(
        (g) => g.kills !== null && g.deaths !== null && g.assists !== null,
      );
      const playerKda = withKda.length
        ? kdaOf(
            withKda.reduce((s, g) => s + g.kills!, 0),
            withKda.reduce((s, g) => s + g.deaths!, 0),
            withKda.reduce((s, g) => s + g.assists!, 0),
          )
        : null;
      rows.push({
        key,
        playerId: best.playerId,
        name: best.playerName,
        role: best.position,
        tier: best.tier,
        division: best.division,
        lp: best.lp,
        lpDelta: base ? lpDelta(best, base.ranks[best.puuid]) : null,
        games: mine.length,
        wins,
        losses: mine.length - wins,
        kda: playerKda,
        score: formScore({
          games: mine.length,
          wins,
          kda: playerKda,
          goldDiff15: avgGd(mine),
        }),
        champions,
      });
    }
    if (rows.length === 0) continue;
    rows.sort(
      (a, b) =>
        (ROLE_ORDER.indexOf(a.role ?? "") + 1 || 9) - (ROLE_ORDER.indexOf(b.role ?? "") + 1 || 9) ||
        b.games - a.games,
    );
    const first = [...players.values()][0][0];
    const teamGames = rows.reduce((s, r) => s + r.games, 0);
    const teamWins = rows.reduce((s, r) => s + r.wins, 0);
    out.push({
      gprTeamId,
      teamId: first.teamId,
      name: first.teamName,
      leagueSlug: first.leagueSlug,
      games: teamGames,
      wins: teamWins,
      losses: teamGames - teamWins,
      score: teamFormScore(rows),
      players: rows,
    });
  }
  out.sort((a, b) => b.games - a.games || b.wins - a.wins);
  return {
    teams: out,
    days,
    since,
    syncedAt,
    lpBaseDate: base?.date ?? null,
    events,
    internationals,
  };
}
