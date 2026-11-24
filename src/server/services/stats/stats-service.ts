import {
  quantiles,
  SCORE_METRICS,
  type GameScoreScale,
  type ScoreMetric,
} from "@/lib/live/game-score";
import { memoByStamp } from "@/server/db/change-stamp";
import {
  buildPlayerTable,
  buildTeamTable,
  type PlayerGameRow,
  type TeamGameRow,
} from "@/lib/stats/entity-table";
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { patchGroups, stageLabels, stageMenu } from "@/lib/stats/pro-filters";
import type { ChampionGameRow } from "@/lib/stats/champion-insights";
import type { Team } from "@/lib/domain/esports";
import type { ItemUseRow } from "@/lib/stats/item-usage";
import { rateWithInterval, type RateWithInterval } from "@/lib/stats/rates";
import { getDatabase } from "@/server/db/client";

export interface ChampionStat {
  championId: string;
  picks: number;
  wins: number;
  bans: number;
  /** 篩選範圍內有選角資料的總局數。 */
  games: number;
  pickRate: number;
  banRate: number;
  /** Fearless BP%：被選、被禁或被同系列前面的局選走（鎖定）的局數 ÷ 總局數。 */
  presence: number;
  winRate: RateWithInterval;
  roles: Array<{ role: string; picks: number }>;
}

/** 英雄表的效能欄位（ChampionStatsTable）；分母為 0 或沒有資料時為 null。 */
export interface ChampionPerformance {
  kills: number;
  deaths: number;
  assists: number;
  kda: number;
  /** 參團率：（擊殺＋助攻）占全隊擊殺。 */
  kp: number | null;
  /** 15 分鐘對位金錢領先的比例。 */
  laneWinRate: number | null;
  /** 15 分鐘對位金差的場均。 */
  gd15: number | null;
  /** 15 分鐘對位補刀差的場均。 */
  csd15: number | null;
  /** 比對位對手晚選的比例，只算有 BP 順序的局。 */
  counterRate: number | null;
  cspm: number | null;
  gpm: number | null;
  dpm: number | null;
  /** 傷害占全隊對英雄傷害的比例。 */
  damageShare: number | null;
  /** 每分鐘承受傷害，來源是 Oracle's Elixir（ADR-153）。 */
  dtpm: number | null;
  vspm: number | null;
}

/** 同路對位一列，數字都是左邊英雄（championId）的。 */
export interface MatchupRow {
  role: string;
  championId: string;
  opponentId: string;
  games: number;
  wins: number;
  winRate: number;
  laneWinRate: number | null;
  gd15: number | null;
  csd15: number | null;
  kda: number;
  opponentKda: number;
}

export interface StatsFilter {
  competitionIds?: string[];
  /** 版本前綴，例如 "16.21"（符合 "16.21" 與 "16.21.1"）。 */
  patch?: string | null;
  /** 只算這一年開賽的對局（ADR-031：歷史匯入後預設今年，避免舊版本數據混入）。 */
  year?: number | null;
  /** 階段選項：Cup、Swiss、Knockout 等，對應哪些原始階段見 `stageLabels`。 */
  stage?: string | null;
  /** `stage` 展開成的原始階段；由 StatsService 算好，呼叫端不用傳。 */
  stageIn?: readonly string[];
  /** 開賽日期區間（UTC，含頭尾，YYYY-MM-DD）。 */
  from?: string | null;
  to?: string | null;
  /** 只算這個路線的選用；禁用不分路線。 */
  role?: string | null;
  /** 只算這位選手打的局，選用也只算他的。 */
  playerId?: string | null;
}

export interface StatsResult {
  games: number;
  /** 有禁用紀錄的局數（禁用率的分母）。 */
  gamesWithBans: number;
  champions: ChampionStat[];
}

/** 英雄在某一路線的戰績加總（系統 Tier 用）。 */
export interface ChampionRoleStat {
  championId: string;
  role: string;
  picks: number;
  wins: number;
  /** 有 KDA 數據的局數與加總。 */
  statGames: number;
  kills: number;
  deaths: number;
  assists: number;
}

/** 對上某個同路線對手的戰績（以本英雄的角度）。 */
export interface MatchupStat {
  opponentId: string;
  games: number;
  wins: number;
  winRate: RateWithInterval;
}

/** 使用某英雄的職業選手（依場次排序）。 */
export interface ChampionPlayerStat {
  playerId: string;
  handle: string;
  /** 該選手最近一場用此英雄時的隊伍。 */
  team: Team | null;
  games: number;
  wins: number;
  kills: number;
  deaths: number;
  assists: number;
}

/** 某件裝備在本英雄最終出裝中出現的場次與勝場（同一局同一件只算一次）。 */
export interface ItemUsageStat {
  itemId: string;
  games: number;
  wins: number;
}

export interface ChampionItemsResult {
  /** 有出裝資料的場次（分母）。 */
  games: number;
  items: ItemUsageStat[];
}

/** 已結束且有勝方的對局，加上賽事與版本篩選。 */
function scope(filter: StatsFilter) {
  const where: string[] = ["g.status = 'completed'", "g.winner_team_id IS NOT NULL"];
  const args: Record<string, unknown> = {};
  if (filter.competitionIds?.length) {
    where.push(`s.competition_id IN (${filter.competitionIds.map((_, i) => `@c${i}`).join(",")})`);
    filter.competitionIds.forEach((c, i) => (args[`c${i}`] = c));
  }
  if (filter.year) {
    where.push("s.scheduled_at >= @yearStart AND s.scheduled_at < @yearEnd");
    args.yearStart = `${filter.year}-01-01`;
    args.yearEnd = `${filter.year + 1}-01-01`;
  }
  if (filter.patch) {
    where.push("(g.patch_version = @patch OR g.patch_version LIKE @patchPrefix)");
    args.patch = filter.patch;
    args.patchPrefix = `${filter.patch}.%`;
  }
  if (filter.stageIn) {
    if (filter.stageIn.length === 0) where.push("0");
    else {
      where.push(`s.stage IN (${filter.stageIn.map((_, i) => `@st${i}`).join(",")})`);
      filter.stageIn.forEach((v, i) => (args[`st${i}`] = v));
    }
  }
  if (filter.from) {
    where.push("substr(s.scheduled_at, 1, 10) >= @from");
    args.from = filter.from;
  }
  if (filter.to) {
    where.push("substr(s.scheduled_at, 1, 10) <= @to");
    args.to = filter.to;
  }
  if (filter.playerId) {
    where.push(
      "EXISTS (SELECT 1 FROM game_participant fp WHERE fp.game_id = g.id AND fp.player_id = @player)",
    );
    args.player = filter.playerId;
  }
  if (filter.role) args.role = filter.role;
  return { where, args };
}

interface StageRow {
  stage: string;
  competition: string;
  year: number;
}

const labelsOf = (r: StageRow): string[] =>
  stageLabels(r.stage, {
    international:
      SUPPORTED_COMPETITIONS.find((c) => c.id === r.competition)?.kind === "international",
    year: r.year,
  });

/** 路線與選手只限制選用那一列，不限制整局（禁用與全隊擊殺仍算整局）。 */
function pickScope(filter: StatsFilter, alias = "gp"): string {
  return [
    filter.role ? ` AND ${alias}.role = @role` : "",
    filter.playerId ? ` AND ${alias}.player_id = @player` : "",
  ].join("");
}

/**
 * 英雄職業賽統計（H-03）：只計已結束且有勝方的對局。
 * 選角來自每局選手英雄；禁用優先用 BP 看板紀錄，該局沒有時改用匯入的隊伍禁用（`game_team_stat.bans_json`，
 * 例如 Leaguepedia），同一局不重複計算。
 */
let scaleCache: { at: number; scale: GameScoreScale } | null = null;

export class StatsService {
  constructor(private readonly db: Database.Database) {}

  /** 有已結束對局的年份（新到舊），年份切換用。 */
  years(): number[] {
    return (
      this.db
        .prepare(
          `SELECT DISTINCT CAST(substr(s.scheduled_at, 1, 4) AS INTEGER) AS y
           FROM game g JOIN series s ON s.id = g.series_id
           WHERE g.status = 'completed' ORDER BY y DESC`,
        )
        .all() as Array<{ y: number }>
    ).map((r) => r.y);
  }

  /**
   * 範圍內最新一場已結束對局的日期（YYYY-MM-DD）；沒有比賽時為 null。
   * 數據表的名次升降用它往前推 7 天當「上一期」（使用者 2026-11-08）。
   */
  latestGameDate(input: StatsFilter = {}): string | null {
    const { where, args } = scope(this.withStages(input));
    const row = this.db
      .prepare(
        `SELECT MAX(substr(s.scheduled_at, 1, 10)) AS d FROM game g JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")}`,
      )
      .get(args) as { d: string | null };
    return row.d;
  }

  /**
   * 名次升降的「上一期」（使用者 2026-11-08，比照排行頁 ▲▼）：同樣的篩選，只算到範圍內最新一場的 7 天前。
   * 使用者自己設了更早的 to 時取較早者；from 晚於一週前、或範圍內沒有比賽時回傳 null（不顯示升降）。
   */
  previousWeekFilter<F extends StatsFilter>(filter: F): { filter: F; label: string } | null {
    const latest = this.latestGameDate(filter);
    if (!latest) return null;
    const weekAgo = new Date(Date.parse(`${latest}T00:00:00Z`) - 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    if (filter.from && weekAgo < filter.from) return null;
    return {
      filter: { ...filter, to: filter.to && filter.to < weekAgo ? filter.to : weekAgo },
      label: `As of ${weekAgo.slice(5).replace("-", "/")}`,
    };
  }

  /** 最近一場已結束對局的版本；BP 頁沒有直播版本時顯示。 */
  latestPlayedPatch(): string | null {
    const row = this.db
      .prepare(
        `SELECT g.patch_version AS patch FROM game g JOIN series s ON s.id = g.series_id
         WHERE g.status = 'completed' AND g.patch_version IS NOT NULL
         ORDER BY s.scheduled_at DESC LIMIT 1`,
      )
      .get() as { patch: string } | undefined;
    return row?.patch ?? null;
  }

  /** 範圍內的原始階段，依賽程先後。 */
  private stageRows(where: readonly string[], args: Record<string, unknown>) {
    return this.db
      .prepare(
        `SELECT s.stage AS stage, s.competition_id AS competition,
           CAST(substr(s.scheduled_at, 1, 4) AS INTEGER) AS year, MIN(s.scheduled_at) AS at
         FROM game g JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND s.stage IS NOT NULL
         GROUP BY s.stage, s.competition_id, year ORDER BY at`,
      )
      .all(args) as StageRow[];
  }

  /** 把階段選項展開成原始階段。 */
  private withStages<T extends StatsFilter>(filter: T): T {
    if (!filter.stage) return filter;
    const { where, args } = scope({ ...filter, stage: null, stageIn: undefined });
    const stageIn = this.stageRows(where, args)
      .filter((r) => labelsOf(r).includes(filter.stage!))
      .map((r) => r.stage);
    return { ...filter, stageIn: [...new Set(stageIn)] };
  }

  /** 篩選選單的選項：跟著賽事與賽季變，不跟其他條件變。 */
  filterOptions(filter: Pick<StatsFilter, "competitionIds" | "year"> = {}) {
    const { where, args } = scope({ competitionIds: filter.competitionIds, year: filter.year });
    const inScope = where.join(" AND ");
    const stages = this.stageRows(where, args).flatMap((r) => labelsOf(r));
    const patches = this.db
      .prepare(
        `SELECT DISTINCT g.patch_version AS patch FROM game g JOIN series s ON s.id = g.series_id
         WHERE ${inScope}`,
      )
      .all(args) as Array<{ patch: string | null }>;
    const players = this.db
      .prepare(
        `SELECT DISTINCT p.id AS id, p.handle AS name
         FROM game_participant gp JOIN player p ON p.id = gp.player_id
         JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${inScope} ORDER BY p.handle COLLATE NOCASE`,
      )
      .all(args) as Array<{ id: string; name: string }>;
    // 同名選手選不出來，只留第一位以外的會選錯人，所以同名都不列。
    const nameCount = new Map<string, number>();
    for (const p of players) {
      const key = p.name.toLowerCase();
      nameCount.set(key, (nameCount.get(key) ?? 0) + 1);
    }
    return {
      stages: stageMenu(stages),
      patches: patchGroups(patches.map((p) => p.patch)),
      players: players.filter((p) => nameCount.get(p.name.toLowerCase()) === 1),
    };
  }

  /**
   * 英雄的效能數據：比例與每分鐘數值都用總和相除，不是每場比例再平均，長局短局才不會失真。
   * 比賽時間來自開始與結束時間，10–90 分鐘以外視為資料有問題，不算進每分鐘數值。
   * 承傷的來源已經是每分鐘，直接平均。
   */
  championPerformance(input: StatsFilter = {}): Map<string, ChampionPerformance> {
    return memoByStamp(this.db, `championPerformance:${JSON.stringify(input)}`, () =>
      this.computeChampionPerformance(input),
    );
  }

  private computeChampionPerformance(input: StatsFilter): Map<string, ChampionPerformance> {
    const filter = this.withStages(input);
    const { where, args } = scope(filter);
    const inScope = where.join(" AND ");
    const picks = pickScope(filter);
    const minutes = "(julianday(g.ended_at) - julianday(g.started_at)) * 1440";
    const perMinute = (column: string) =>
      `SUM(CASE WHEN gp.${column} IS NOT NULL AND ${minutes} BETWEEN 10 AND 90 THEN gp.${column} END) AS ${column}Sum,
       SUM(CASE WHEN gp.${column} IS NOT NULL AND ${minutes} BETWEEN 10 AND 90 THEN ${minutes} END) AS ${column}Minutes`;
    const rows = this.db
      .prepare(
        `WITH team_totals AS (
           SELECT gp.game_id, gp.team_id, SUM(gp.kills) AS k, SUM(gp.damage) AS dmg
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           WHERE ${inScope} GROUP BY gp.game_id, gp.team_id
         )
         SELECT gp.champion_id AS c, COUNT(*) AS n,
           SUM(gp.kills) AS k, SUM(gp.deaths) AS d, SUM(gp.assists) AS a, SUM(tt.k) AS teamKills,
           SUM(gp.damage) AS damage, SUM(CASE WHEN gp.damage IS NOT NULL THEN tt.dmg END) AS teamDamage,
           COUNT(gp.gold_diff_15) AS laneN,
           SUM(CASE WHEN gp.gold_diff_15 > 0 THEN 1 ELSE 0 END) AS laneWins,
           AVG(gp.gold_diff_15) AS gd15, AVG(gp.cs_diff_15) AS csd15, AVG(gp.dtpm) AS dtpm,
           ${perMinute("gold")}, ${perMinute("damage")}, ${perMinute("vision_score")}, ${perMinute("cs")}
         FROM game_participant gp
         JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         JOIN team_totals tt ON tt.game_id = gp.game_id AND tt.team_id = gp.team_id
         WHERE ${inScope} AND gp.champion_id IS NOT NULL${picks}
         GROUP BY gp.champion_id`,
      )
      .all(args) as Array<{
      c: string;
      n: number;
      k: number | null;
      d: number | null;
      a: number | null;
      teamKills: number | null;
      damage: number | null;
      teamDamage: number | null;
      laneN: number;
      laneWins: number;
      gd15: number | null;
      csd15: number | null;
      dtpm: number | null;
      goldSum: number | null;
      goldMinutes: number | null;
      damageSum: number | null;
      damageMinutes: number | null;
      vision_scoreSum: number | null;
      vision_scoreMinutes: number | null;
      csSum: number | null;
      csMinutes: number | null;
    }>;
    const counters = this.db
      .prepare(
        `SELECT gp.champion_id AS c, COUNT(*) AS n,
           SUM(CASE WHEN mine.seq > opp.seq THEN 1 ELSE 0 END) AS later
         FROM game_participant gp
         JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         JOIN game_participant o ON o.game_id = gp.game_id AND o.role = gp.role AND o.team_id <> gp.team_id
         CROSS JOIN draft_action mine ON mine.game_id = gp.game_id AND mine.type = 'pick' AND mine.champion_id = gp.champion_id
         CROSS JOIN draft_action opp ON opp.game_id = gp.game_id AND opp.type = 'pick' AND opp.champion_id = o.champion_id
         WHERE ${inScope} AND gp.champion_id IS NOT NULL${picks}
         GROUP BY gp.champion_id`,
      )
      .all(args) as Array<{ c: string; n: number; later: number }>;
    // CROSS JOIN（使用者 2026-11-23：網站很卡）：SQLite 原本先整張掃 draft_action（38 萬列）再套範圍，約 0.9 秒；
    // CROSS JOIN 固定先篩出範圍內的局，再用 (game_id, seq) 索引逐局查選角順序。
    const counterOf = new Map(counters.map((r) => [r.c, r]));
    const ratio = (top: number | null, bottom: number | null) =>
      top !== null && bottom ? top / bottom : null;
    const result = new Map<string, ChampionPerformance>();
    for (const r of rows) {
      const k = r.k ?? 0;
      const d = r.d ?? 0;
      const a = r.a ?? 0;
      const counter = counterOf.get(r.c);
      result.set(r.c, {
        kills: k / r.n,
        deaths: d / r.n,
        assists: a / r.n,
        kda: (k + a) / Math.max(1, d),
        kp: ratio(k + a, r.teamKills),
        laneWinRate: ratio(r.laneWins, r.laneN),
        gd15: r.gd15,
        csd15: r.csd15,
        counterRate: counter ? counter.later / counter.n : null,
        cspm: ratio(r.csSum, r.csMinutes),
        gpm: ratio(r.goldSum, r.goldMinutes),
        dpm: ratio(r.damageSum, r.damageMinutes),
        damageShare: ratio(r.damage, r.teamDamage),
        dtpm: r.dtpm,
        vspm: ratio(r.vision_scoreSum, r.vision_scoreMinutes),
      });
    }
    return result;
  }

  /**
   * 單局 Score 的比較基準（ADR-177）：最近一年已結束對局的每位選手單局數據，依路線算分位數。
   * 定義和賽後表一致：KDA、KP、DMG%、DMG/Gold（傷害佔比 ÷ 經濟佔比）、GD（終局對位經濟差）、DTH%、VSPM。
   */
  gameScoreScale(now = Date.now()): GameScoreScale {
    if (scaleCache && now - scaleCache.at < 6 * 3_600_000) return scaleCache.scale;
    const from = new Date(now - 365 * 86_400_000).toISOString().slice(0, 10);
    const rows = this.db
      .prepare(
        `WITH t AS (
           SELECT gp.game_id, gp.team_id, SUM(gp.kills) AS k, SUM(gp.deaths) AS d, SUM(gp.damage) AS dmg, SUM(gp.gold) AS gold
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           WHERE g.status = 'completed' AND s.scheduled_at >= @from GROUP BY gp.game_id, gp.team_id
         )
         SELECT gp.role, gp.kills, gp.deaths, gp.assists, gp.gold, gp.damage, gp.vision_score AS vision,
           (julianday(g.ended_at) - julianday(g.started_at)) * 1440 AS minutes,
           t.k AS tk, t.d AS td, t.dmg AS tdmg, t.gold AS tgold, o.gold AS ogold
         FROM game_participant gp
         JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         JOIN t ON t.game_id = gp.game_id AND t.team_id = gp.team_id
         LEFT JOIN game_participant o ON o.game_id = gp.game_id AND o.role = gp.role AND o.team_id <> gp.team_id
         WHERE g.status = 'completed' AND s.scheduled_at >= @from AND gp.kills IS NOT NULL`,
      )
      .all({ from }) as Array<Record<string, number | string | null>>;
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const byRole = new Map<string, Record<ScoreMetric, number[]>>();
    for (const r of rows) {
      const role = String(r.role);
      const bag =
        byRole.get(role) ??
        ({ kda: [], kp: [], damageShare: [], conv: [], gd: [], deathShare: [], vspm: [] } as Record<
          ScoreMetric,
          number[]
        >);
      byRole.set(role, bag);
      const k = num(r.kills) ?? 0;
      const d = num(r.deaths) ?? 0;
      const a = num(r.assists) ?? 0;
      const tk = num(r.tk);
      const td = num(r.td);
      const dmg = num(r.damage);
      const tdmg = num(r.tdmg);
      const gold = num(r.gold);
      const tgold = num(r.tgold);
      const og = num(r.ogold);
      const m = num(r.minutes);
      const vision = num(r.vision);
      bag.kda.push((k + a) / Math.max(1, d));
      if (tk) bag.kp.push((k + a) / tk);
      if (td !== null) bag.deathShare.push(td > 0 ? d / td : 0);
      if (dmg !== null && tdmg) {
        bag.damageShare.push(dmg / tdmg);
        if (gold !== null && tgold) bag.conv.push(dmg / tdmg / (gold / tgold));
      }
      if (gold !== null && og !== null) bag.gd.push(gold - og);
      if (vision !== null && m !== null && m >= 10 && m <= 90) bag.vspm.push(vision / m);
    }
    const roles: GameScoreScale["roles"] = {};
    for (const [role, bag] of byRole)
      roles[role] = Object.fromEntries(
        SCORE_METRICS.flatMap((metric) =>
          bag[metric].length >= 30 ? [[metric, quantiles(bag[metric])]] : [],
        ),
      );
    const scale: GameScoreScale = { roles, games: rows.length, from };
    scaleCache = { at: now, scale };
    return scale;
  }

  /** 隊伍數據表（ADR-170）：一局一列取出，彙總在 `entity-table.ts`。 */
  teamTable(input: StatsFilter = {}) {
    const { where, args } = scope(this.withStages(input));
    const inScope = where.join(" AND ");
    const minutes = "(julianday(g.ended_at) - julianday(g.started_at)) * 1440";
    const rows = this.db
      .prepare(
        `WITH totals AS (
           SELECT gp.game_id, gp.team_id, SUM(gp.kills) AS k, SUM(gp.deaths) AS d, SUM(gp.gold) AS gold,
             SUM(gp.damage) AS dmg, SUM(gp.vision_score) AS vs
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           WHERE ${inScope} GROUP BY gp.game_id, gp.team_id
         )
         SELECT g.id AS gameId, g.series_id AS seriesId, g.ordinal, ts.team_id AS teamId, t.name, t.code,
           g.blue_team_id AS blueId, g.winner_team_id AS winner, ${minutes} AS minutes,
           (SELECT side FROM draft_action d WHERE d.game_id = g.id AND d.seq = 1) AS firstSide,
           ts.first_tower, ts.first_dragon, ts.first_baron, ts.heralds, ts.grubs, ts.dragons,
           ts.gold_diff_10, ts.gold_diff_25, x.k, x.d, x.gold, x.dmg, x.vs
         FROM game_team_stat ts
         JOIN game g ON g.id = ts.game_id JOIN series s ON s.id = g.series_id
         JOIN team t ON t.id = ts.team_id
         LEFT JOIN totals x ON x.game_id = ts.game_id AND x.team_id = ts.team_id
         WHERE ${inScope}
         ORDER BY g.series_id, g.ordinal`,
      )
      .all(args) as Array<Record<string, string | number | null>>;
    const bit = (v: unknown) => (v === null || v === undefined ? null : v === 1);
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const previous = new Map<string, boolean>();
    const games: TeamGameRow[] = rows.map((r) => {
      const teamId = String(r.teamId);
      const seriesKey = `${r.seriesId}|${teamId}`;
      const won = r.winner === teamId;
      const lost = previous.get(seriesKey);
      previous.set(seriesKey, !won);
      const blue = r.blueId === teamId;
      const m = num(r.minutes);
      return {
        gameId: String(r.gameId),
        seriesId: String(r.seriesId),
        ordinal: Number(r.ordinal),
        teamId,
        name: String(r.name),
        code: String(r.code),
        blue,
        won,
        minutes: m !== null && m >= 10 && m <= 90 ? m : null,
        firstPick: r.firstSide === null ? null : r.firstSide === (blue ? "blue" : "red"),
        lostPrevious: lost === undefined ? null : lost,
        firstTower: bit(r.first_tower),
        firstDragon: bit(r.first_dragon),
        firstBaron: bit(r.first_baron),
        heralds: num(r.heralds),
        grubs: num(r.grubs),
        dragons: num(r.dragons),
        goldDiff10: num(r.gold_diff_10),
        goldDiff25: num(r.gold_diff_25),
        kills: num(r.k),
        deaths: num(r.d),
        gold: num(r.gold),
        damage: num(r.dmg),
        vision: num(r.vs),
      };
    });
    const pools = this.db
      .prepare(
        `SELECT gp.team_id AS t, COUNT(DISTINCT gp.champion_id) AS n
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${inScope} AND gp.champion_id IS NOT NULL GROUP BY gp.team_id`,
      )
      .all(args) as Array<{ t: string; n: number }>;
    return buildTeamTable(games, new Map(pools.map((p) => [p.t, p.n])));
  }

  /** 選手數據表（ADR-170）。路線篩選只算那條路的局。 */
  playerTable(input: StatsFilter = {}) {
    const filter = this.withStages(input);
    const { where, args } = scope(filter);
    const inScope = where.join(" AND ");
    const minutes = "(julianday(g.ended_at) - julianday(g.started_at)) * 1440";
    const rows = this.db
      .prepare(
        `WITH totals AS (
           SELECT gp.game_id, gp.team_id, SUM(gp.kills) AS k, SUM(gp.deaths) AS d, SUM(gp.damage) AS dmg
           FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
           WHERE ${inScope} GROUP BY gp.game_id, gp.team_id
         )
         SELECT gp.player_id AS playerId, p.handle, gp.team_id AS teamId, t.code AS teamCode, t.name AS teamName,
           gp.role, gp.champion_id AS championId, s.scheduled_at AS at, g.winner_team_id AS winner, ${minutes} AS minutes,
           gp.kills, gp.deaths, gp.assists, gp.gold, gp.damage, gp.vision_score AS vision, gp.dtpm,
           gp.gold_diff_10 AS goldDiff10, gp.gold_diff_25 AS goldDiff25,
           gp.kills_10 AS kills10, gp.deaths_10 AS deaths10, gp.assists_10 AS assists10,
           o.kills_10 AS oppKills10, o.deaths_10 AS oppDeaths10, o.assists_10 AS oppAssists10,
           gp.first_blood_kill AS firstBloodKill, gp.first_blood_assist AS firstBloodAssist,
           gp.first_blood_victim AS firstBloodVictim, x.k AS teamKills, x.d AS teamDeaths, x.dmg AS teamDamage,
           mine.seq AS mySeq, opp.seq AS oppSeq
         FROM game_participant gp
         JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         JOIN player p ON p.id = gp.player_id JOIN team t ON t.id = gp.team_id
         LEFT JOIN totals x ON x.game_id = gp.game_id AND x.team_id = gp.team_id
         LEFT JOIN game_participant o ON o.game_id = gp.game_id AND o.role = gp.role AND o.team_id <> gp.team_id
         LEFT JOIN draft_action mine ON mine.game_id = gp.game_id AND mine.type = 'pick' AND mine.champion_id = gp.champion_id
         LEFT JOIN draft_action opp ON opp.game_id = gp.game_id AND opp.type = 'pick' AND opp.champion_id = o.champion_id
         WHERE ${inScope}${pickScope(filter)}`,
      )
      .all(args) as Array<
      Omit<PlayerGameRow, "won" | "minutes" | "counter"> & {
        winner: string;
        minutes: number | null;
        mySeq: number | null;
        oppSeq: number | null;
      }
    >;
    return buildPlayerTable(
      rows.map(({ winner, mySeq, oppSeq, minutes: m, ...r }) => ({
        ...r,
        won: winner === r.teamId,
        minutes: m !== null && m >= 10 && m <= 90 ? m : null,
        counter: mySeq === null || oppSeq === null ? null : mySeq > oppSeq,
      })),
    );
  }

  /**
   * 同路對位表：沒指定英雄時每組只留一列（左邊是勝率較高的一方，平手看 ID），指定時左邊固定是該英雄。
   * 依局數排序；`total` 是截斷前的總數。
   */
  matchupTable(
    input: StatsFilter = {},
    options: { championId?: string | null; minGames?: number; limit?: number } = {},
  ): { rows: MatchupRow[]; total: number } {
    const filter = this.withStages(input);
    const { where, args } = scope(filter);
    const championId = options.championId ?? null;
    const raw = this.db
      .prepare(
        `SELECT me.role AS role, me.champion_id AS a, o.champion_id AS b, COUNT(*) AS games,
           SUM(CASE WHEN g.winner_team_id = me.team_id THEN 1 ELSE 0 END) AS wins,
           COUNT(me.gold_diff_15) AS laneN,
           SUM(CASE WHEN me.gold_diff_15 > 0 THEN 1 ELSE 0 END) AS laneWins,
           AVG(me.gold_diff_15) AS gd15, AVG(me.cs_diff_15) AS csd15,
           SUM(me.kills) AS k, SUM(me.deaths) AS d, SUM(me.assists) AS a2,
           SUM(o.kills) AS ok, SUM(o.deaths) AS od, SUM(o.assists) AS oa
         FROM game_participant me
         JOIN game_participant o ON o.game_id = me.game_id AND o.role = me.role AND o.team_id <> me.team_id
         JOIN game g ON g.id = me.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND me.champion_id IS NOT NULL AND o.champion_id IS NOT NULL
           ${pickScope(filter, "me")}${championId ? " AND me.champion_id = @champion" : ""}
         GROUP BY me.role, me.champion_id, o.champion_id
         HAVING COUNT(*) >= @minGames`,
      )
      .all({
        ...args,
        ...(championId ? { champion: championId } : {}),
        minGames: options.minGames ?? 1,
      }) as Array<{
      role: string;
      a: string;
      b: string;
      games: number;
      wins: number;
      laneN: number;
      laneWins: number;
      gd15: number | null;
      csd15: number | null;
      k: number | null;
      d: number | null;
      a2: number | null;
      ok: number | null;
      od: number | null;
      oa: number | null;
    }>;
    // 指定選手時對面不會有對應的一列，也不能去重。
    const keepBoth = !!championId || !!filter.playerId;
    const rows = raw
      .filter((r) => keepBoth || r.wins * 2 > r.games || (r.wins * 2 === r.games && r.a < r.b))
      .map((r) => ({
        role: r.role,
        championId: r.a,
        opponentId: r.b,
        games: r.games,
        wins: r.wins,
        winRate: r.wins / r.games,
        laneWinRate: r.laneN > 0 ? r.laneWins / r.laneN : null,
        gd15: r.gd15,
        csd15: r.csd15,
        kda: ((r.k ?? 0) + (r.a2 ?? 0)) / Math.max(1, r.d ?? 0),
        opponentKda: ((r.ok ?? 0) + (r.oa ?? 0)) / Math.max(1, r.od ?? 0),
      }))
      .sort(
        (a, b) =>
          b.games - a.games ||
          b.winRate - a.winRate ||
          a.championId.localeCompare(b.championId) ||
          a.opponentId.localeCompare(b.opponentId),
      );
    return { rows: rows.slice(0, options.limit ?? rows.length), total: rows.length };
  }

  /**
   * 第一輪禁、選率（使用者 2026-11-08：BP 選角列 FB%、FP%）：前 12 手（6 禁＋6 選，draft_action.seq ≤ 12）
   * 裡被禁、被選的局數 ÷ 有禁選順序資料的局數。沒有禁選順序的局（只匯入賽後禁用）不列入分母。
   */
  championPhaseOne(input: StatsFilter = {}): {
    games: number;
    bans: Map<string, number>;
    picks: Map<string, number>;
  } {
    const filter = this.withStages(input);
    const { where, args } = scope(filter);
    const from = `FROM draft_action da JOIN game g ON g.id = da.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")}`;
    const games = (
      this.db.prepare(`SELECT COUNT(DISTINCT da.game_id) AS n ${from}`).get(args) as { n: number }
    ).n;
    const rows = this.db
      .prepare(
        `SELECT da.champion_id AS c, da.type AS type, COUNT(DISTINCT da.game_id) AS n ${from}
           AND da.seq <= 12 AND da.champion_id IS NOT NULL GROUP BY da.champion_id, da.type`,
      )
      .all(args) as Array<{ c: string; type: "ban" | "pick"; n: number }>;
    const rate = (type: "ban" | "pick") =>
      new Map(
        rows
          .filter((r) => r.type === type)
          .map((r) => [r.c, games > 0 ? Math.min(1, r.n / games) : 0]),
      );
    return { games, bans: rate("ban"), picks: rate("pick") };
  }

  /**
   * Fearless BP（使用者 2026-11-08：比賽的 BP 統計一律用無懼選角條件；與 BP 頁賽事數據 ADR-124 同算法）：
   * 每一局「有出場」＝這局被選（依篩選的路線／選手）、被禁，或被同系列前面的局選走而鎖定。
   * 鎖定只在該系列真的是 Fearless 時才算（整個系列沒有同一隻英雄被選兩次；2025 年仍有少數舊賽制）；
   * 前面的局不在篩選範圍（例如換了版本）也照樣算，因為鎖定是賽制事實。回傳英雄 → 出場局數。
   */
  private fearlessPresence(
    where: string[],
    args: Record<string, unknown>,
    filter: StatsFilter,
    bansByGame: ReadonlyMap<string, readonly string[]>,
  ): Map<string, number> {
    const cond = where.join(" AND ");
    const scoped = this.db
      .prepare(
        `SELECT g.id AS gameId, gp.champion_id AS c
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${cond} AND gp.champion_id IS NOT NULL${pickScope(filter)}`,
      )
      .all(args) as Array<{ gameId: string; c: string }>;
    const gamesInScope = this.db
      .prepare(
        `SELECT g.id AS id, g.series_id AS sid, g.ordinal AS o
         FROM game g JOIN series s ON s.id = g.series_id
         WHERE ${cond} AND EXISTS (SELECT 1 FROM game_participant gp WHERE gp.game_id = g.id AND gp.champion_id IS NOT NULL)`,
      )
      .all(args) as Array<{ id: string; sid: string; o: number }>;
    // 同系列所有局的選用（不受篩選限制），用來算鎖定與判斷是不是 Fearless。
    const seriesPicks = this.db
      .prepare(
        `SELECT g.series_id AS sid, g.ordinal AS o, gp.champion_id AS c
         FROM game_participant gp JOIN game g ON g.id = gp.game_id
         WHERE gp.champion_id IS NOT NULL AND g.series_id IN (
           SELECT DISTINCT g.series_id FROM game g JOIN series s ON s.id = g.series_id WHERE ${cond})`,
      )
      .all(args) as Array<{ sid: string; o: number; c: string }>;
    const bySeries = new Map<string, Array<{ o: number; c: string }>>();
    for (const p of seriesPicks) bySeries.set(p.sid, [...(bySeries.get(p.sid) ?? []), p]);
    const fearless = new Set(
      [...bySeries].filter(([, l]) => new Set(l.map((p) => p.c)).size === l.length).map(([s]) => s),
    );
    const picksByGame = new Map<string, string[]>();
    for (const p of scoped) picksByGame.set(p.gameId, [...(picksByGame.get(p.gameId) ?? []), p.c]);
    const count = new Map<string, number>();
    for (const g of gamesInScope) {
      const locked = fearless.has(g.sid)
        ? (bySeries.get(g.sid) ?? []).filter((p) => p.o < g.o).map((p) => p.c)
        : [];
      const here = new Set([
        ...(picksByGame.get(g.id) ?? []),
        ...(bansByGame.get(g.id) ?? []),
        ...locked,
      ]);
      for (const c of here) count.set(c, (count.get(c) ?? 0) + 1);
    }
    return count;
  }

  championStats(input: StatsFilter = {}): StatsResult {
    // 同一篩選、資料庫沒寫入時沿用（使用者 2026-11-23：網站很卡；英雄頁上週對比會再算一次）。
    return memoByStamp(this.db, `championStats:${JSON.stringify(input)}`, () =>
      this.computeChampionStats(input),
    );
  }

  private computeChampionStats(input: StatsFilter): StatsResult {
    const filter = this.withStages(input);
    const { where, args } = scope(filter);
    const gameFilter = `FROM game g JOIN series s ON s.id = g.series_id WHERE ${where.join(" AND ")}`;

    const games = (
      this.db
        .prepare(
          `SELECT COUNT(DISTINCT g.id) AS n ${gameFilter} AND EXISTS (SELECT 1 FROM game_participant gp WHERE gp.game_id = g.id AND gp.champion_id IS NOT NULL)`,
        )
        .get(args) as { n: number }
    ).n;

    const picks = this.db
      .prepare(
        `SELECT gp.champion_id AS c, gp.role AS role, COUNT(*) AS picks,
           SUM(CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END) AS wins
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id IS NOT NULL${pickScope(filter)}
         GROUP BY gp.champion_id, gp.role`,
      )
      .all(args) as Array<{ c: string; role: string; picks: number; wins: number }>;
    const draftBans = this.db
      .prepare(
        `SELECT da.game_id AS gameId, da.champion_id AS c
         FROM draft_action da JOIN game g ON g.id = da.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND da.type = 'ban' AND da.champion_id IS NOT NULL`,
      )
      .all(args) as Array<{ gameId: string; c: string }>;
    const importedBans = this.db
      .prepare(
        `SELECT ts.game_id AS gameId, ts.bans_json AS bans
         FROM game_team_stat ts JOIN game g ON g.id = ts.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")}`,
      )
      .all(args) as Array<{ gameId: string; bans: string }>;
    const bansByGame = new Map<string, string[]>();
    for (const b of draftBans) bansByGame.set(b.gameId, [...(bansByGame.get(b.gameId) ?? []), b.c]);
    const draftGames = new Set(bansByGame.keys());
    for (const t of importedBans) {
      if (draftGames.has(t.gameId)) continue;
      const list = JSON.parse(t.bans) as string[];
      if (list.length > 0) bansByGame.set(t.gameId, [...(bansByGame.get(t.gameId) ?? []), ...list]);
    }
    const gamesWithBans = bansByGame.size;
    const bans = new Map<string, number>();
    for (const list of bansByGame.values())
      for (const c of list) bans.set(c, (bans.get(c) ?? 0) + 1);

    const map = new Map<
      string,
      { picks: number; wins: number; bans: number; roles: Map<string, number> }
    >();
    const entry = (c: string) => {
      if (!map.has(c)) map.set(c, { picks: 0, wins: 0, bans: 0, roles: new Map() });
      return map.get(c)!;
    };
    for (const p of picks) {
      const e = entry(p.c);
      e.picks += p.picks;
      e.wins += p.wins;
      e.roles.set(p.role, (e.roles.get(p.role) ?? 0) + p.picks);
    }
    for (const [c, n] of bans) entry(c).bans += n;
    const present = this.fearlessPresence(where, args, filter, bansByGame);

    const champions = [...map.entries()].map(([championId, e]) => ({
      championId,
      picks: e.picks,
      wins: e.wins,
      bans: e.bans,
      games,
      pickRate: games > 0 ? e.picks / games : 0,
      banRate: gamesWithBans > 0 ? e.bans / gamesWithBans : 0,
      presence: games > 0 ? Math.min(1, (present.get(championId) ?? 0) / games) : 0,
      winRate: rateWithInterval(e.wins, e.picks),
      roles: [...e.roles.entries()]
        .map(([role, n]) => ({ role, picks: n }))
        .sort((a, b) => b.picks - a.picks),
    }));
    champions.sort(
      (a, b) =>
        b.presence - a.presence || b.picks - a.picks || a.championId.localeCompare(b.championId),
    );
    return { games, gamesWithBans, champions };
  }

  /**
   * 英雄在各路線的戰績（系統 Tier 用，ADR-052）：選用場次、勝場與 KDA 加總。
   * KDA 只計有賽後數據的局（kills／deaths／assists 皆非空），statGames 為這些局數。
   */
  championRoleStats(filter: StatsFilter = {}): ChampionRoleStat[] {
    const { where, args } = scope(filter);
    return this.db
      .prepare(
        `SELECT gp.champion_id AS championId, gp.role AS role, COUNT(*) AS picks,
           SUM(CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END) AS wins,
           SUM(CASE WHEN gp.kills IS NOT NULL AND gp.deaths IS NOT NULL AND gp.assists IS NOT NULL THEN 1 ELSE 0 END) AS statGames,
           COALESCE(SUM(CASE WHEN gp.deaths IS NOT NULL AND gp.assists IS NOT NULL THEN gp.kills END), 0) AS kills,
           COALESCE(SUM(CASE WHEN gp.kills IS NOT NULL AND gp.assists IS NOT NULL THEN gp.deaths END), 0) AS deaths,
           COALESCE(SUM(CASE WHEN gp.kills IS NOT NULL AND gp.deaths IS NOT NULL THEN gp.assists END), 0) AS assists
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id IS NOT NULL
         GROUP BY gp.champion_id, gp.role`,
      )
      .all(args) as ChampionRoleStat[];
  }

  /** 篩選範圍內有已結束對局的版本（「16.21」這種主次版本，新到舊；以數值排序）。 */
  patches(filter: Omit<StatsFilter, "patch"> = {}): string[] {
    const { where, args } = scope(filter);
    const rows = this.db
      .prepare(
        `SELECT DISTINCT g.patch_version AS v FROM game g JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND g.patch_version IS NOT NULL`,
      )
      .all(args) as Array<{ v: string }>;
    const majorMinor = new Set(
      rows.map((r) => r.v.split(".").slice(0, 2).join(".")).filter((v) => /^\d+\.\d+$/.test(v)),
    );
    const num = (v: string) => v.split(".").map(Number);
    return [...majorMinor].sort((a, b) => {
      const [a1, a2] = num(a);
      const [b1, b2] = num(b);
      return b1 - a1 || b2 - a2;
    });
  }

  /** 同路線對位：本英雄對上每個對手英雄的場次與勝場（只計雙方英雄都已知的局）。 */
  championMatchups(championId: string, filter: StatsFilter = {}): MatchupStat[] {
    const { where, args } = scope(filter);
    const rows = this.db
      .prepare(
        `SELECT o.champion_id AS opponentId, COUNT(*) AS games,
           SUM(CASE WHEN g.winner_team_id = me.team_id THEN 1 ELSE 0 END) AS wins
         FROM game_participant me
         JOIN game_participant o ON o.game_id = me.game_id AND o.role = me.role AND o.team_id <> me.team_id
         JOIN game g ON g.id = me.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND me.champion_id = @champion AND o.champion_id IS NOT NULL
         GROUP BY o.champion_id`,
      )
      .all({ ...args, champion: championId }) as Array<{
      opponentId: string;
      games: number;
      wins: number;
    }>;
    return rows.map((r) => ({ ...r, winRate: rateWithInterval(r.wins, r.games) }));
  }

  /** 最常使用本英雄的職業選手（場次多到少，同場次依勝場）。 */
  championPlayers(championId: string, filter: StatsFilter = {}, limit = 5): ChampionPlayerStat[] {
    const { where, args } = scope(filter);
    const rows = this.db
      .prepare(
        `SELECT gp.player_id AS playerId, p.handle AS handle, COUNT(*) AS games,
           SUM(CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END) AS wins,
           COALESCE(SUM(gp.kills), 0) AS kills, COALESCE(SUM(gp.deaths), 0) AS deaths,
           COALESCE(SUM(gp.assists), 0) AS assists,
           (SELECT x.team_id FROM game_participant x JOIN game xg ON xg.id = x.game_id
             WHERE x.player_id = gp.player_id AND x.champion_id = @champion
             ORDER BY COALESCE(xg.started_at, '') DESC LIMIT 1) AS teamId
         FROM game_participant gp JOIN player p ON p.id = gp.player_id
           JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id = @champion
         GROUP BY gp.player_id ORDER BY games DESC, wins DESC LIMIT @limit`,
      )
      .all({ ...args, champion: championId, limit }) as Array<
      Omit<ChampionPlayerStat, "team"> & { teamId: string | null }
    >;
    const teamOf = this.db.prepare("SELECT * FROM team WHERE id = ?");
    return rows.map(({ teamId, ...r }) => {
      const t = teamId ? (teamOf.get(teamId) as Record<string, unknown> | undefined) : undefined;
      return {
        ...r,
        team: t
          ? {
              id: t.id as string,
              name: t.name as string,
              code: t.code as string,
              aliases: JSON.parse((t.aliases_json as string) ?? "[]") as string[],
              logoRef: (t.logo_ref as string | null) ?? null,
            }
          : null,
      };
    });
  }

  /** 範圍內所有有出裝資料的出場（裝備頁的使用統計；職業賽沒有時間軸）。 */
  itemRows(filter: StatsFilter = {}): ItemUseRow[] {
    const { where, args } = scope(filter);
    const rows = this.db
      .prepare(
        `SELECT gp.champion_id AS championId, gp.role AS role, gp.items_json AS items,
           CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END AS win,
           CAST((julianday(g.ended_at) - julianday(g.started_at)) * 86400 AS INTEGER) AS durationS
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.items_json IS NOT NULL AND gp.champion_id IS NOT NULL`,
      )
      .all(args) as Array<{
      championId: string;
      role: string;
      items: string;
      win: number;
      durationS: number | null;
    }>;
    return rows.map((r) => ({
      championId: r.championId,
      role: r.role,
      win: r.win === 1,
      items: JSON.parse(r.items) as string[],
      purchases: null,
      durationS: r.durationS,
    }));
  }

  /** 本英雄每一場的整理後資料（進階百分比與趨勢用）；隊伍總計有任一選手缺值時為 null。 */
  championGames(championId: string, filter: StatsFilter = {}): ChampionGameRow[] {
    const { where, args } = scope(filter);
    const team = (col: string) =>
      `(SELECT CASE WHEN COUNT(x.${col}) = COUNT(*) THEN SUM(x.${col}) END FROM game_participant x
        WHERE x.game_id = gp.game_id AND x.team_id = gp.team_id)`;
    const rows = this.db
      .prepare(
        `SELECT CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END AS win,
           CASE WHEN gp.team_id = g.blue_team_id THEN 'blue' ELSE 'red' END AS side,
           gp.role AS role, gp.kills AS kills, gp.assists AS assists, gp.gold AS gold, gp.damage AS damage,
           ${team("kills")} AS teamKills, ${team("gold")} AS teamGold, ${team("damage")} AS teamDamage,
           CAST((julianday(g.ended_at) - julianday(g.started_at)) * 86400 AS INTEGER) AS durationS,
           g.patch_version AS patch, COALESCE(g.started_at, s.scheduled_at) AS at
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id = @champion`,
      )
      .all({ ...args, champion: championId }) as Array<
      Omit<ChampionGameRow, "win"> & { win: number }
    >;
    return rows.map((r) => ({ ...r, win: r.win === 1 }));
  }

  /** 本英雄的最終出裝統計；只計有出裝資料的局（舊資料 items_json 為 NULL，不算進分母）。 */
  championItems(championId: string, filter: StatsFilter = {}): ChampionItemsResult {
    const { where, args } = scope(filter);
    const rows = this.db
      .prepare(
        `SELECT gp.items_json AS items, CASE WHEN g.winner_team_id = gp.team_id THEN 1 ELSE 0 END AS win
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE ${where.join(" AND ")} AND gp.champion_id = @champion AND gp.items_json IS NOT NULL`,
      )
      .all({ ...args, champion: championId }) as Array<{ items: string; win: number }>;
    const usage = new Map<string, { games: number; wins: number }>();
    for (const r of rows) {
      for (const id of new Set(JSON.parse(r.items) as string[])) {
        const u = usage.get(id) ?? { games: 0, wins: 0 };
        u.games++;
        u.wins += r.win;
        usage.set(id, u);
      }
    }
    return {
      games: rows.length,
      items: [...usage.entries()]
        .map(([itemId, u]) => ({ itemId, ...u }))
        .sort((a, b) => b.games - a.games || a.itemId.localeCompare(b.itemId)),
    };
  }
}

export function getStatsService(): StatsService {
  return new StatsService(getDatabase());
}
