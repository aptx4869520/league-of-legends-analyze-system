/**
 * 勝率背後的因素與系列賽回測（模型強化，2026-11-04）。
 * 因素只用 asOf 之前的對局，作為背景說明：模型仍只用 Elo，這些數字不混入勝率。
 */
import {
  byTime,
  DEFAULT_ELO,
  eloRunner,
  expectedScore,
  type EloGame,
  type PredictionRecord,
} from "./elo";
import { seriesWinProbability } from "./series";

export interface WinLoss {
  wins: number;
  games: number;
}

export interface TeamContext {
  rating: number;
  /** 近 10 局的評分變化（目前評分 − 第 10 局前的評分）；不足 10 局時用全部。 */
  momentum: number;
  /** 近 10 局勝負。 */
  recent: WinLoss;
  /** asOf 同一年的藍方、紅方勝負。 */
  blue: WinLoss;
  red: WinLoss;
}

export interface MatchupContext {
  team1: TeamContext;
  team2: TeamContext;
  /** 近兩年的交手（以局計）。 */
  headToHead: { team1Wins: number; team2Wins: number };
}

const RECENT = 10;
const H2H_YEARS = 2;

/** 兩隊在 asOf（不含）之前的對戰背景。 */
export function matchupContext(
  games: readonly EloGame[],
  team1: string,
  team2: string,
  asOf: string,
  config = DEFAULT_ELO,
): MatchupContext {
  const elo = eloRunner(config);
  const history = new Map<string, Array<{ before: number; won: boolean }>>();
  const year = asOf.slice(0, 4);
  const sides = new Map<string, { blue: WinLoss; red: WinLoss }>();
  const h2hFrom = `${Number(year) - H2H_YEARS + 1}`;
  const h2h = { team1Wins: 0, team2Wins: 0 };
  for (const g of byTime(games)) {
    if (g.at >= asOf) break;
    const before = {
      blue: elo.rating(g.blueTeamId, g.at, g.blueRegion),
      red: elo.rating(g.redTeamId, g.at, g.redRegion),
    };
    elo.play(g);
    for (const [team, side] of [
      [g.blueTeamId, "blue"],
      [g.redTeamId, "red"],
    ] as const) {
      if (team !== team1 && team !== team2) continue;
      const won = g.winnerTeamId === team;
      const list = history.get(team) ?? [];
      list.push({ before: before[side], won });
      history.set(team, list);
      if (g.at.slice(0, 4) === year) {
        const s = sides.get(team) ?? { blue: { wins: 0, games: 0 }, red: { wins: 0, games: 0 } };
        s[side].games++;
        if (won) s[side].wins++;
        sides.set(team, s);
      }
    }
    const pair = new Set([g.blueTeamId, g.redTeamId]);
    if (pair.has(team1) && pair.has(team2) && g.at >= h2hFrom) {
      if (g.winnerTeamId === team1) h2h.team1Wins++;
      else if (g.winnerTeamId === team2) h2h.team2Wins++;
    }
  }
  const team = (id: string): TeamContext => {
    const list = history.get(id) ?? [];
    const last = list.slice(-RECENT);
    const rating = elo.rating(id, asOf);
    const s = sides.get(id) ?? { blue: { wins: 0, games: 0 }, red: { wins: 0, games: 0 } };
    return {
      rating,
      momentum: last.length ? rating - last[0].before : 0,
      recent: { wins: last.filter((x) => x.won).length, games: last.length },
      blue: s.blue,
      red: s.red,
    };
  };
  return { team1: team(team1), team2: team(team2), headToHead: h2h };
}

export interface BacktestSeries {
  id: string;
  /** 第一局開打（或排定）時間。 */
  at: string;
  team1Id: string;
  team2Id: string;
  bestOf: 1 | 3 | 5;
  team1Won: boolean;
}

/**
 * 系列賽層級的回測：每個系列賽在 at 之前的評分預測系列賽勝率（單局勝率 → 二項式），
 * 再與實際勝負比較。兩隊各需 minGames 局歷史才納入。
 */
export function seriesBacktestRecords(
  games: readonly EloGame[],
  series: readonly BacktestSeries[],
  minGames = 5,
  config = DEFAULT_ELO,
): PredictionRecord[] {
  const elo = eloRunner(config);
  const sortedGames = byTime(games);
  const sortedSeries = [...series].sort(
    (a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id),
  );
  const out: PredictionRecord[] = [];
  let gi = 0;
  for (const s of sortedSeries) {
    while (gi < sortedGames.length && sortedGames[gi].at < s.at) elo.play(sortedGames[gi++]);
    const ready =
      (elo.count.get(s.team1Id) ?? 0) >= minGames && (elo.count.get(s.team2Id) ?? 0) >= minGames;
    if (!ready) continue;
    const p = seriesWinProbability(
      expectedScore(elo.rating(s.team1Id, s.at), elo.rating(s.team2Id, s.at)),
      s.bestOf,
    );
    out.push({ id: s.id, at: s.at, p, y: s.team1Won ? 1 : 0 });
  }
  return out;
}
