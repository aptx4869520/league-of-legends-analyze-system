/**
 * 單排英雄統計（ADR-026）：回傳與職業賽 StatsService 相同的格式，英雄頁共用同一組元件。
 * 範圍以 soloq_match.game_start 篩選；近期沒有資料時退回最近一段（soloq-range.ts，ADR-519）。
 */
import type Database from "better-sqlite3";
import type { PathRow } from "@/lib/stats/build-paths";
import type { ChampionGameRow } from "@/lib/stats/champion-insights";
import type { ItemUseRow } from "@/lib/stats/item-usage";
import { rateWithInterval } from "@/lib/stats/rates";
import { getDatabase } from "@/server/db/client";
import type {
  ChampionItemsResult,
  MatchupStat,
  StatsResult,
  ChampionRoleStat,
} from "@/server/services/stats/stats-service";
import type { SoloqWindow } from "./soloq-crawl";
import { resolveSoloqRange, type SoloqRange } from "./soloq-range";

/** Riot teamPosition → 專案路線代碼。 */
const POSITION_ROLE: Record<string, string> = {
  TOP: "top",
  JUNGLE: "jungle",
  MIDDLE: "mid",
  BOTTOM: "bot",
  UTILITY: "support",
};

export class SoloqStatsService {
  private readonly ranges = new Map<SoloqWindow, SoloqRange>();

  constructor(
    private readonly db: Database.Database,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** 實際使用的範圍（頁面標示日期用）；同一個實例只查一次。 */
  range(window: SoloqWindow): SoloqRange {
    let r = this.ranges.get(window);
    if (!r) this.ranges.set(window, (r = resolveSoloqRange(this.db, window, this.now())));
    return r;
  }

  private scope(window: SoloqWindow) {
    const { start, end } = this.range(window);
    return { start: start.toISOString(), end: end.toISOString() };
  }

  /** 本英雄每一場（offset＝1 時為前一段等長時間，用於勝率趨勢）。 */
  championGames(championId: string, window: SoloqWindow, offset = 0): ChampionGameRow[] {
    const { start, end } = this.range(window);
    const span = end.getTime() - start.getTime();
    const range = {
      start: new Date(start.getTime() - span * offset).toISOString(),
      end: new Date(end.getTime() - span * offset).toISOString(),
    };
    const team = (col: string) =>
      `(SELECT CASE WHEN COUNT(x.${col}) = COUNT(*) THEN SUM(x.${col}) END FROM soloq_participant x
        WHERE x.match_id = p.match_id AND x.team_id = p.team_id)`;
    const rows = this.db
      .prepare(
        `SELECT p.win AS win, CASE WHEN p.team_id = 100 THEN 'blue' ELSE 'red' END AS side,
           p.position AS position, p.kills AS kills, p.assists AS assists, p.gold AS gold,
           p.damage AS damage, ${team("kills")} AS teamKills, ${team("gold")} AS teamGold,
           ${team("damage")} AS teamDamage, m.duration_s AS durationS, m.patch AS patch,
           m.game_start AS at
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE m.game_start >= @start AND m.game_start < @end AND p.champion_id = @champion`,
      )
      .all({ ...range, champion: championId }) as Array<
      Omit<ChampionGameRow, "win" | "role"> & { win: number; position: string | null }
    >;
    return rows.map(({ position, ...r }) => ({
      ...r,
      win: r.win === 1,
      role: position ? (POSITION_ROLE[position] ?? null) : null,
    }));
  }

  /** 範圍內所有出場（裝備頁的使用統計；細節版本 2 的對局有時間軸購買紀錄）。 */
  itemRows(window: SoloqWindow): ItemUseRow[] {
    const rows = this.db
      .prepare(
        `SELECT p.champion_id AS championId, p.position AS position, p.win AS win,
           p.items_json AS items, p.purchases_json AS purchases, m.duration_s AS durationS
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE m.game_start >= @start AND m.game_start < @end`,
      )
      .all(this.scope(window)) as Array<{
      championId: string;
      position: string | null;
      win: number;
      items: string;
      purchases: string | null;
      durationS: number | null;
    }>;
    return rows.map((r) => ({
      championId: r.championId,
      durationS: r.durationS,
      role: r.position ? (POSITION_ROLE[r.position] ?? null) : null,
      win: r.win === 1,
      items: JSON.parse(r.items) as string[],
      purchases: r.purchases ? (JSON.parse(r.purchases) as Array<[string, number]>) : null,
    }));
  }

  /** 出裝順序、符文、召喚師技能、技能加點與流派用的資料（只有細節版本 2 的對局有值）。 */
  championBuildRows(championId: string, window: SoloqWindow): PathRow[] {
    const rows = this.db
      .prepare(
        `SELECT p.win AS win, p.runes_json AS runes, p.spells_json AS spells,
           p.purchases_json AS purchases, p.skills AS skills, p.items_json AS items,
           p.position AS position
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE m.game_start >= @start AND m.game_start < @end AND p.champion_id = @champion
           AND m.detail_version >= 2`,
      )
      .all({ ...this.scope(window), champion: championId }) as Array<{
      win: number;
      runes: string | null;
      spells: string | null;
      purchases: string | null;
      skills: string | null;
      items: string;
      position: string | null;
    }>;
    const parse = <T>(v: string | null): T | null => (v ? (JSON.parse(v) as T) : null);
    return rows.map((r) => ({
      win: r.win === 1,
      runes: parse(r.runes),
      spells: parse(r.spells),
      purchases: parse(r.purchases),
      skills: r.skills,
      items: JSON.parse(r.items) as string[],
      role: r.position ? (POSITION_ROLE[r.position] ?? null) : null,
    }));
  }

  championStats(window: SoloqWindow): StatsResult {
    const range = this.scope(window);
    const inRange = "m.game_start >= @start AND m.game_start < @end";
    const matches = this.db
      .prepare(`SELECT m.bans_json AS bans FROM soloq_match m WHERE ${inRange}`)
      .all(range) as Array<{ bans: string }>;
    const games = matches.length;
    const bans = new Map<string, number>();
    let gamesWithBans = 0;
    for (const m of matches) {
      const list = new Set(JSON.parse(m.bans) as string[]);
      if (list.size > 0) gamesWithBans++;
      for (const c of list) bans.set(c, (bans.get(c) ?? 0) + 1);
    }
    const picks = this.db
      .prepare(
        `SELECT p.champion_id AS c, p.position AS position, COUNT(*) AS picks, SUM(p.win) AS wins
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE ${inRange} GROUP BY p.champion_id, p.position`,
      )
      .all(range) as Array<{ c: string; position: string | null; picks: number; wins: number }>;
    const map = new Map<string, { picks: number; wins: number; roles: Map<string, number> }>();
    for (const p of picks) {
      const e = map.get(p.c) ?? { picks: 0, wins: 0, roles: new Map() };
      e.picks += p.picks;
      e.wins += p.wins;
      const role = p.position ? POSITION_ROLE[p.position] : undefined;
      if (role) e.roles.set(role, (e.roles.get(role) ?? 0) + p.picks);
      map.set(p.c, e);
    }
    for (const c of bans.keys())
      if (!map.has(c)) map.set(c, { picks: 0, wins: 0, roles: new Map() });
    const champions = [...map.entries()].map(([championId, e]) => {
      const b = bans.get(championId) ?? 0;
      return {
        championId,
        picks: e.picks,
        wins: e.wins,
        bans: b,
        games,
        pickRate: games > 0 ? e.picks / games : 0,
        banRate: gamesWithBans > 0 ? b / gamesWithBans : 0,
        presence: games > 0 ? Math.min(1, (e.picks + b) / games) : 0,
        winRate: rateWithInterval(e.wins, e.picks),
        roles: [...e.roles.entries()]
          .map(([role, n]) => ({ role, picks: n }))
          .sort((a, b2) => b2.picks - a.picks),
      };
    });
    champions.sort((a, b) => b.presence - a.presence || b.picks - a.picks);
    return { games, gamesWithBans, champions };
  }

  /** 英雄在各位置的戰績（系統 Tier「積分」來源，ADR-052）；沒有位置的場次不計。 */
  championRoleStats(window: SoloqWindow): ChampionRoleStat[] {
    const rows = this.db
      .prepare(
        `SELECT p.champion_id AS championId, p.position AS position, COUNT(*) AS picks, SUM(p.win) AS wins,
           SUM(CASE WHEN p.kills IS NOT NULL AND p.deaths IS NOT NULL AND p.assists IS NOT NULL THEN 1 ELSE 0 END) AS statGames,
           COALESCE(SUM(CASE WHEN p.deaths IS NOT NULL AND p.assists IS NOT NULL THEN p.kills END), 0) AS kills,
           COALESCE(SUM(CASE WHEN p.kills IS NOT NULL AND p.assists IS NOT NULL THEN p.deaths END), 0) AS deaths,
           COALESCE(SUM(CASE WHEN p.kills IS NOT NULL AND p.deaths IS NOT NULL THEN p.assists END), 0) AS assists
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE m.game_start >= @start AND m.game_start < @end AND p.position IS NOT NULL
         GROUP BY p.champion_id, p.position`,
      )
      .all(this.scope(window)) as Array<Omit<ChampionRoleStat, "role"> & { position: string }>;
    return rows.flatMap(({ position, ...r }) =>
      POSITION_ROLE[position] ? [{ ...r, role: POSITION_ROLE[position] }] : [],
    );
  }

  /** 同位置對位（雙方 position 相同且非空）。 */
  championMatchups(championId: string, window: SoloqWindow): MatchupStat[] {
    const rows = this.db
      .prepare(
        `SELECT o.champion_id AS opponentId, COUNT(*) AS games, SUM(me.win) AS wins
         FROM soloq_participant me
         JOIN soloq_participant o ON o.match_id = me.match_id AND o.position = me.position
           AND o.team_id <> me.team_id
         JOIN soloq_match m ON m.id = me.match_id
         WHERE m.game_start >= @start AND m.game_start < @end
           AND me.champion_id = @champion AND me.position IS NOT NULL
         GROUP BY o.champion_id`,
      )
      .all({ ...this.scope(window), champion: championId }) as Array<{
      opponentId: string;
      games: number;
      wins: number;
    }>;
    return rows.map((r) => ({ ...r, winRate: rateWithInterval(r.wins, r.games) }));
  }

  championItems(championId: string, window: SoloqWindow): ChampionItemsResult {
    const rows = this.db
      .prepare(
        `SELECT p.items_json AS items, p.win AS win
         FROM soloq_participant p JOIN soloq_match m ON m.id = p.match_id
         WHERE m.game_start >= @start AND m.game_start < @end AND p.champion_id = @champion`,
      )
      .all({ ...this.scope(window), champion: championId }) as Array<{
      items: string;
      win: number;
    }>;
    const usage = new Map<string, { games: number; wins: number }>();
    for (const r of rows)
      for (const id of new Set(JSON.parse(r.items) as string[])) {
        const u = usage.get(id) ?? { games: 0, wins: 0 };
        u.games++;
        u.wins += r.win;
        usage.set(id, u);
      }
    return {
      games: rows.length,
      items: [...usage.entries()]
        .map(([itemId, u]) => ({ itemId, ...u }))
        .sort((a, b) => b.games - a.games || a.itemId.localeCompare(b.itemId)),
    };
  }
}

export function getSoloqStatsService(): SoloqStatsService {
  return new SoloqStatsService(getDatabase());
}
