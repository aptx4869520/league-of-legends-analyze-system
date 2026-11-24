/**
 * 隊伍與選手數據表的純計算：把一局一列的資料彙總成一隊／一人一列，再算 ATK、DEF、Score。
 * ATK、DEF 是同一批比較對象裡的平均百分位（0–100），Score＝ATK×0.7＋DEF×0.3，場次少時往 50 收。
 */
import { percentileIn } from "./metric-tone";

/** 少於這個場次不參與比較，也不列入。 */
export const MIN_ENTITY_GAMES = 3;
/** Score 往 50 收的先驗局數：3 局的 90 分不該和 30 局的 90 分一樣。 */
const SCORE_PRIOR_GAMES = 2;

const sum = (values: ReadonlyArray<number | null>) => {
  const ok = values.filter((v): v is number => v !== null);
  return ok.length ? ok.reduce((a, b) => a + b, 0) : null;
};
const mean = (values: ReadonlyArray<number | null>) => {
  const ok = values.filter((v): v is number => v !== null);
  return ok.length ? ok.reduce((a, b) => a + b, 0) / ok.length : null;
};
const ratio = (top: number | null, bottom: number | null) =>
  top !== null && bottom ? top / bottom : null;
const rate = (flags: ReadonlyArray<boolean | null>) => {
  const ok = flags.filter((v): v is boolean => v !== null);
  return ok.length ? ok.filter(Boolean).length / ok.length : null;
};

/** 這個指標越高越好（false 表示越低越好）。 */
export type MetricSpec<T> = readonly [keyof T & string, boolean];

/** 平均百分位；缺值的指標不算，全部缺值回 null。 */
export function ratingOf<T extends object>(
  row: T,
  peers: readonly T[],
  metrics: ReadonlyArray<MetricSpec<T>>,
): number | null {
  const parts = metrics.flatMap(([key, higher]) => {
    const value = row[key] as number | null;
    if (value === null || value === undefined) return [];
    const list = peers.flatMap((p) => {
      const v = p[key] as number | null;
      return v === null || v === undefined ? [] : [v];
    });
    const p = percentileIn(value, list);
    return [higher ? p : 1 - p];
  });
  return parts.length ? (parts.reduce((a, b) => a + b, 0) / parts.length) * 100 : null;
}

export function blendScore(attack: number | null, defense: number | null, games: number) {
  if (attack === null || defense === null) return null;
  const raw = attack * 0.7 + defense * 0.3;
  return 50 + ((raw - 50) * games) / (games + SCORE_PRIOR_GAMES);
}

// ---------- 隊伍 ----------

export interface TeamGameRow {
  gameId: string;
  seriesId: string;
  ordinal: number;
  teamId: string;
  name: string;
  code: string;
  blue: boolean;
  won: boolean;
  /** 10–90 分鐘以外是資料問題，傳 null。 */
  minutes: number | null;
  firstPick: boolean | null;
  /** 這個系列賽上一局輸了；第一局或不知道為 null。 */
  lostPrevious: boolean | null;
  firstTower: boolean | null;
  firstDragon: boolean | null;
  firstBaron: boolean | null;
  heralds: number | null;
  grubs: number | null;
  dragons: number | null;
  goldDiff10: number | null;
  goldDiff25: number | null;
  kills: number | null;
  deaths: number | null;
  gold: number | null;
  damage: number | null;
  vision: number | null;
}

export interface TeamTableRow {
  teamId: string;
  name: string;
  code: string;
  games: number;
  wins: number;
  winRate: number;
  seriesWins: number;
  series: number;
  minutes: number | null;
  firstPickRate: number | null;
  firstPickAfterLoss: number | null;
  afterLossGames: number;
  blueRate: number;
  sideDiff: number | null;
  pool: number;
  firstTower: number | null;
  firstTowerWin: number | null;
  grubs2: number | null;
  firstDragon: number | null;
  herald: number | null;
  dragons: number | null;
  firstBaron: number | null;
  gd10: number | null;
  midGold: number | null;
  midGoldWin: number | null;
  gpm: number | null;
  dpm: number | null;
  killsPerMin: number | null;
  deathsPerMin: number | null;
  kd: number | null;
  vspm: number | null;
  attack: number | null;
  defense: number | null;
  score: number | null;
}

const TEAM_ATTACK: ReadonlyArray<MetricSpec<TeamTableRow>> = [
  ["killsPerMin", true],
  ["dpm", true],
  ["gpm", true],
  ["gd10", true],
  ["midGold", true],
  ["firstTower", true],
];
const TEAM_DEFENSE: ReadonlyArray<MetricSpec<TeamTableRow>> = [
  ["deathsPerMin", false],
  ["firstDragon", true],
  ["dragons", true],
  ["herald", true],
  ["firstBaron", true],
  ["vspm", true],
];

const groupBy = <T>(rows: readonly T[], key: (row: T) => string) => {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const list = out.get(key(r));
    if (list) list.push(r);
    else out.set(key(r), [r]);
  }
  return out;
};

export function buildTeamTable(
  games: readonly TeamGameRow[],
  pools: ReadonlyMap<string, number>,
): { rows: TeamTableRow[]; total: number } {
  const groups = [...groupBy(games, (g) => g.teamId).values()];
  const all = groups.map((list): TeamTableRow => {
    const wins = list.filter((g) => g.won).length;
    const timed = list.filter((g) => g.minutes !== null);
    const minutes = sum(timed.map((g) => g.minutes));
    const perMinute = (pick: (g: TeamGameRow) => number | null) => {
      const ok = timed.filter((g) => pick(g) !== null);
      return ratio(sum(ok.map(pick)), sum(ok.map((g) => g.minutes)));
    };
    const series = [...groupBy(list, (g) => g.seriesId).values()];
    const seriesWins = series.filter((s) => {
      const w = s.filter((g) => g.won).length;
      return w > s.length - w;
    }).length;
    const blue = list.filter((g) => g.blue);
    const red = list.filter((g) => !g.blue);
    const blueWr = rate(blue.map((g) => g.won));
    const redWr = rate(red.map((g) => g.won));
    const afterLoss = list.filter((g) => g.lostPrevious === true);
    const tower = list.filter((g) => g.firstTower === true);
    const mid = list.filter((g) => g.goldDiff10 !== null && g.goldDiff25 !== null);
    const midLead = mid.filter((g) => g.goldDiff25! - g.goldDiff10! > 0);
    const k = sum(timed.map((g) => g.kills));
    const d = sum(timed.map((g) => g.deaths));
    return {
      teamId: list[0].teamId,
      name: list[0].name,
      code: list[0].code,
      games: list.length,
      wins,
      winRate: wins / list.length,
      seriesWins,
      series: series.length,
      minutes: timed.length && minutes !== null ? minutes / timed.length : null,
      firstPickRate: rate(list.map((g) => g.firstPick)),
      firstPickAfterLoss: rate(afterLoss.map((g) => g.firstPick)),
      afterLossGames: afterLoss.length,
      blueRate: blue.length / list.length,
      sideDiff: blueWr !== null && redWr !== null ? blueWr - redWr : null,
      pool: pools.get(list[0].teamId) ?? 0,
      firstTower: rate(list.map((g) => g.firstTower)),
      firstTowerWin: rate(tower.map((g) => g.won)),
      grubs2: rate(list.map((g) => (g.grubs === null ? null : g.grubs >= 2))),
      firstDragon: rate(list.map((g) => g.firstDragon)),
      herald: rate(list.map((g) => (g.heralds === null ? null : g.heralds > 0))),
      dragons: mean(list.map((g) => g.dragons)),
      firstBaron: rate(list.map((g) => g.firstBaron)),
      gd10: mean(list.map((g) => g.goldDiff10)),
      midGold: mid.length ? mean(mid.map((g) => g.goldDiff25! - g.goldDiff10!)) : null,
      midGoldWin: rate(midLead.map((g) => g.won)),
      gpm: perMinute((g) => g.gold),
      dpm: perMinute((g) => g.damage),
      killsPerMin: perMinute((g) => g.kills),
      deathsPerMin: perMinute((g) => g.deaths),
      kd: k !== null && d !== null ? k / Math.max(1, d) : null,
      vspm: perMinute((g) => g.vision),
      attack: null,
      defense: null,
      score: null,
    };
  });
  const peers = all.filter((r) => r.games >= MIN_ENTITY_GAMES);
  for (const r of peers) {
    r.attack = ratingOf(r, peers, TEAM_ATTACK);
    r.defense = ratingOf(r, peers, TEAM_DEFENSE);
    r.score = blendScore(r.attack, r.defense, r.games);
  }
  return {
    rows: peers.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.games - a.games),
    total: all.length,
  };
}

// ---------- 選手 ----------

export interface PlayerGameRow {
  playerId: string;
  handle: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  role: string;
  championId: string | null;
  at: string;
  won: boolean;
  minutes: number | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  gold: number | null;
  damage: number | null;
  vision: number | null;
  dtpm: number | null;
  goldDiff10: number | null;
  goldDiff25: number | null;
  kills10: number | null;
  deaths10: number | null;
  assists10: number | null;
  oppKills10: number | null;
  oppDeaths10: number | null;
  oppAssists10: number | null;
  firstBloodKill: number | null;
  firstBloodAssist: number | null;
  firstBloodVictim: number | null;
  teamKills: number | null;
  teamDeaths: number | null;
  teamDamage: number | null;
  /** 比對位對手晚選；沒有 BP 順序為 null。 */
  counter: boolean | null;
}

export interface PlayerTableRow {
  playerId: string;
  handle: string;
  teamId: string;
  teamCode: string;
  teamName: string;
  role: string;
  games: number;
  wins: number;
  winRate: number;
  pool: number;
  kp: number | null;
  counterRate: number | null;
  kda: number | null;
  kills: number;
  deaths: number;
  assists: number;
  kdaDiff10: number | null;
  laneWinRate: number | null;
  gd10: number | null;
  damageShare: number | null;
  deathShare: number | null;
  firstBloodDiff: number | null;
  damagePerGold: number | null;
  midGold: number | null;
  gpm: number | null;
  dpm: number | null;
  dtpm: number | null;
  vspm: number | null;
  attack: number | null;
  defense: number | null;
  score: number | null;
}

const PLAYER_ATTACK: ReadonlyArray<MetricSpec<PlayerTableRow>> = [
  ["kda", true],
  ["kp", true],
  ["dpm", true],
  ["damageShare", true],
  ["damagePerGold", true],
  ["gd10", true],
  ["midGold", true],
];
const PLAYER_DEFENSE: ReadonlyArray<MetricSpec<PlayerTableRow>> = [
  ["deaths", false],
  ["deathShare", false],
  ["kdaDiff10", true],
  ["firstBloodDiff", true],
  ["vspm", true],
];
/** 同路比較對象太少就和全部選手比。 */
const MIN_ROLE_PEERS = 5;

export function buildPlayerTable(games: readonly PlayerGameRow[]): {
  rows: PlayerTableRow[];
  total: number;
} {
  const all = [...groupBy(games, (g) => g.playerId).values()].map((list): PlayerTableRow => {
    const latest = list.reduce((a, b) => (b.at > a.at ? b : a));
    const roleCount = groupBy(list, (g) => g.role);
    const role = [...roleCount.entries()].sort((a, b) => b[1].length - a[1].length)[0][0];
    const wins = list.filter((g) => g.won).length;
    const n = list.length;
    const k = sum(list.map((g) => g.kills)) ?? 0;
    const d = sum(list.map((g) => g.deaths)) ?? 0;
    const a = sum(list.map((g) => g.assists)) ?? 0;
    const timed = list.filter((g) => g.minutes !== null);
    const perMinute = (pick: (g: PlayerGameRow) => number | null) => {
      const ok = timed.filter((g) => pick(g) !== null);
      return ratio(sum(ok.map(pick)), sum(ok.map((g) => g.minutes)));
    };
    const has = (
      pick: (g: PlayerGameRow) => number | null,
      of: (g: PlayerGameRow) => number | null,
    ) => {
      const ok = list.filter((g) => pick(g) !== null && of(g) !== null);
      return ratio(sum(ok.map(pick)), sum(ok.map(of)));
    };
    const lane = list.filter((g) => g.goldDiff10 !== null);
    const mid = list.filter((g) => g.goldDiff10 !== null && g.goldDiff25 !== null);
    const early = list.filter(
      (g) =>
        g.kills10 !== null &&
        g.deaths10 !== null &&
        g.assists10 !== null &&
        g.oppKills10 !== null &&
        g.oppDeaths10 !== null &&
        g.oppAssists10 !== null,
    );
    const earlyKda = (
      ks: (g: PlayerGameRow) => number | null,
      ds: (g: PlayerGameRow) => number | null,
      as: (g: PlayerGameRow) => number | null,
    ) =>
      ((sum(early.map(ks)) ?? 0) + (sum(early.map(as)) ?? 0)) /
      Math.max(1, sum(early.map(ds)) ?? 0);
    const fb = list.filter((g) => g.firstBloodKill !== null && g.firstBloodVictim !== null);
    const goldGames = list.filter((g) => g.gold !== null && g.damage !== null);
    return {
      playerId: list[0].playerId,
      handle: list[0].handle,
      teamId: latest.teamId,
      teamCode: latest.teamCode,
      teamName: latest.teamName,
      role,
      games: n,
      wins,
      winRate: wins / n,
      pool: new Set(list.flatMap((g) => g.championId ?? [])).size,
      kp: ratio(k + a, sum(list.map((g) => g.teamKills))),
      counterRate: rate(list.map((g) => g.counter)),
      kda: (k + a) / Math.max(1, d),
      kills: k / n,
      deaths: d / n,
      assists: a / n,
      kdaDiff10: early.length
        ? earlyKda(
            (g) => g.kills10,
            (g) => g.deaths10,
            (g) => g.assists10,
          ) -
          earlyKda(
            (g) => g.oppKills10,
            (g) => g.oppDeaths10,
            (g) => g.oppAssists10,
          )
        : null,
      laneWinRate: lane.length ? lane.filter((g) => g.goldDiff10! > 0).length / lane.length : null,
      gd10: mean(lane.map((g) => g.goldDiff10)),
      damageShare: has(
        (g) => g.damage,
        (g) => g.teamDamage,
      ),
      deathShare: has(
        (g) => g.deaths,
        (g) => g.teamDeaths,
      ),
      firstBloodDiff: fb.length
        ? fb.filter((g) => g.firstBloodKill === 1 || g.firstBloodAssist === 1).length / fb.length -
          fb.filter((g) => g.firstBloodVictim === 1).length / fb.length
        : null,
      damagePerGold: goldGames.length
        ? ratio(sum(goldGames.map((g) => g.damage)), sum(goldGames.map((g) => g.gold)))
        : null,
      midGold: mid.length ? mean(mid.map((g) => g.goldDiff25! - g.goldDiff10!)) : null,
      gpm: perMinute((g) => g.gold),
      dpm: perMinute((g) => g.damage),
      dtpm: mean(list.map((g) => g.dtpm)),
      vspm: perMinute((g) => g.vision),
      attack: null,
      defense: null,
      score: null,
    };
  });
  const eligible = all.filter((r) => r.games >= MIN_ENTITY_GAMES);
  const byRole = groupBy(eligible, (r) => r.role);
  for (const r of eligible) {
    const roleMates = byRole.get(r.role) ?? [];
    const peers = roleMates.length >= MIN_ROLE_PEERS ? roleMates : eligible;
    r.attack = ratingOf(r, peers, PLAYER_ATTACK);
    r.defense = ratingOf(r, peers, PLAYER_DEFENSE);
    r.score = blendScore(r.attack, r.defense, r.games);
  }
  return {
    rows: eligible.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.games - a.games),
    total: all.length,
  };
}
