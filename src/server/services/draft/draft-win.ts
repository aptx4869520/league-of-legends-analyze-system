/**
 * BP 勝率因素（ADR-109）：訓練與線上共用同一份計算，兩邊不會算出不一樣的東西。
 * 所有統計都用時間查詢，只看「比賽當天之前」的資料，回測與回看舊比賽都不會用到未來。
 */
import type Database from "better-sqlite3";
import type { Role } from "@/lib/domain/esports";
import { assignRoles, ROLES, type MetaStat } from "@/lib/draft/next-pick";
import { shrunk, type SideValues, SIDE_FEATURES } from "@/lib/draft/win-model";

const DAY = 86_400_000;
export const dayOf = (at: number) => Math.floor(at / DAY) * DAY;
export const CHAMP_DAYS = 60;
export const GOLD_DAYS = 120;
export const ROLE_DAYS = 240;
export const YEAR_DAYS = 365;

/** 一個鍵的時間序列（累積值，查任一時間窗都是 O(log n)）。 */
class Series {
  private readonly at: number[] = [];
  private readonly wins: number[] = [0];
  private readonly gold: number[] = [0];
  private readonly goldN: number[] = [0];

  push(at: number, won: boolean, gd: number | null) {
    this.at.push(at);
    this.wins.push(this.wins.at(-1)! + (won ? 1 : 0));
    this.gold.push(this.gold.at(-1)! + (gd ?? 0));
    this.goldN.push(this.goldN.at(-1)! + (gd === null ? 0 : 1));
  }

  private lower(t: number) {
    let lo = 0;
    let hi = this.at.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.at[mid] < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  stat(before: number, days: number) {
    const a = this.lower(before - days * DAY);
    const b = this.lower(before);
    return {
      games: b - a,
      wins: this.wins[b] - this.wins[a],
      gold: this.gold[b] - this.gold[a],
      goldGames: this.goldN[b] - this.goldN[a],
    };
  }
}

const EMPTY = { games: 0, wins: 0, gold: 0, goldGames: 0 };
type Stat = typeof EMPTY;

export interface StoreRow {
  gameId: string;
  playerId: string;
  teamId: string;
  role: Role;
  championId: string;
  goldDiff15: number | null;
  won: boolean;
  at: number;
}

export interface LineupPlayer {
  playerId: string;
  handle?: string;
  role: Role;
}

export interface SideInput {
  picks: readonly string[];
  bans: ReadonlyArray<string | null>;
  /** 與 picks 對應的已知位置；未提供時依版本位置比例推測。 */
  roles?: readonly Role[] | null;
  lineup: readonly LineupPlayer[];
}

export interface SlotValue {
  role: Role;
  championId: string;
  playerId: string | null;
  /** 選手用這隻英雄（近一年）。 */
  games: number;
  wins: number;
  /** 15 分鐘金差領先的局數與有資料的局數（贏線）。 */
  laneWins: number;
  laneGames: number;
  champWR: number;
  champGD: number;
  prof: number;
  profGames: number;
}

export interface SideFeatures {
  values: SideValues;
  slots: SlotValue[];
}

export interface MatchupValue {
  role: Role;
  games: number;
  blueWins: number;
  /** 藍方視角的平均 15 分鐘金差；沒有資料為 null。 */
  goldDiff15: number | null;
}

export class DraftStatStore {
  private readonly champRole = new Map<string, Series>();
  private readonly prof = new Map<string, Series>();
  private readonly laneLead = new Map<string, Series>();
  private readonly player = new Map<string, Series>();
  private readonly lane = new Map<string, Series>();
  private readonly duo = new Map<string, Series>();
  private readonly playerChamps = new Map<string, Set<string>>();
  private readonly topCache = new Map<string, number>();

  constructor(rows: readonly StoreRow[]) {
    const games = new Map<string, StoreRow[]>();
    const sorted = [...rows].sort((a, b) => a.at - b.at || a.gameId.localeCompare(b.gameId));
    for (const r of sorted) {
      const list = games.get(r.gameId);
      if (list) list.push(r);
      else games.set(r.gameId, [r]);
    }
    const series = (m: Map<string, Series>, k: string) => {
      let s = m.get(k);
      if (!s) m.set(k, (s = new Series()));
      return s;
    };
    for (const list of games.values()) {
      for (const r of list) {
        series(this.champRole, `${r.role}|${r.championId}`).push(r.at, r.won, r.goldDiff15);
        series(this.prof, `${r.playerId}|${r.championId}`).push(r.at, r.won, r.goldDiff15);
        if (r.goldDiff15 !== null)
          series(this.laneLead, `${r.playerId}|${r.championId}`).push(r.at, r.goldDiff15 > 0, null);
        series(this.player, r.playerId).push(r.at, r.won, null);
        (
          this.playerChamps.get(r.playerId) ??
          this.playerChamps.set(r.playerId, new Set()).get(r.playerId)!
        ).add(r.championId);
      }
      const teams = new Map<string, StoreRow[]>();
      for (const r of list) teams.set(r.teamId, [...(teams.get(r.teamId) ?? []), r]);
      for (const team of teams.values())
        for (let i = 0; i < team.length; i++)
          for (let j = i + 1; j < team.length; j++)
            series(this.duo, duoKey(team[i].championId, team[j].championId)).push(
              team[i].at,
              team[i].won,
              null,
            );
      const [a, b] = [...teams.values()];
      if (a && b)
        for (const x of a) {
          const y = b.find((v) => v.role === x.role);
          if (!y) continue;
          series(this.lane, `${x.role}|${x.championId}|${y.championId}`).push(
            x.at,
            x.won,
            x.goldDiff15,
          );
          series(this.lane, `${x.role}|${y.championId}|${x.championId}`).push(
            x.at,
            y.won,
            y.goldDiff15,
          );
        }
    }
  }

  /** `since`（毫秒）可只載入近期資料，線上預測較快。 */
  static load(db: Database.Database, since?: number): DraftStatStore {
    const rows = db
      .prepare(
        `SELECT gp.game_id AS gameId, gp.player_id AS playerId, gp.team_id AS teamId, gp.role,
           gp.champion_id AS championId, gp.gold_diff_15 AS goldDiff15, g.winner_team_id AS winner,
           COALESCE(g.started_at, s.scheduled_at) AS at
         FROM game_participant gp JOIN game g ON g.id = gp.game_id JOIN series s ON s.id = g.series_id
         WHERE gp.champion_id IS NOT NULL AND g.status = 'completed' AND g.winner_team_id IS NOT NULL
           AND COALESCE(g.started_at, s.scheduled_at) >= ?`,
      )
      .all(since === undefined ? "" : new Date(since).toISOString()) as Array<
      Omit<StoreRow, "won" | "at"> & { winner: string; at: string }
    >;
    return new DraftStatStore(
      rows.map((r) => ({ ...r, won: r.winner === r.teamId, at: Date.parse(r.at) })),
    );
  }

  private get(m: Map<string, Series>, key: string, before: number, days: number): Stat {
    return m.get(key)?.stat(before, days) ?? EMPTY;
  }

  /** 英雄各位置比例（assignRoles 用）。 */
  private meta(ids: readonly string[], before: number) {
    const out = new Map<string, MetaStat>();
    for (const id of ids) {
      const counts = ROLES.map(
        (r) => this.get(this.champRole, `${r}|${id}`, before, ROLE_DAYS).games,
      );
      const total = counts.reduce((a, b) => a + b, 0);
      const roles: MetaStat["roles"] = {};
      ROLES.forEach((r, i) => {
        if (counts[i]) roles[r] = counts[i] / total;
      });
      out.set(id, { presence: 0, roles });
    }
    return out;
  }

  rolesOf(side: Pick<SideInput, "picks" | "roles">, before: number): Role[] {
    if (side.roles && side.roles.length === side.picks.length) return [...side.roles];
    const map = assignRoles(side.picks, this.meta(side.picks, before));
    return side.picks.map((id) => map.get(id) ?? "top");
  }

  /** 選手最常用英雄的場數（近一年），算禁用打到英雄池的比例用。 */
  private topGames(playerId: string, before: number) {
    const key = `${playerId}|${before}`;
    const hit = this.topCache.get(key);
    if (hit !== undefined) return hit;
    if (this.topCache.size > 50_000) this.topCache.clear();
    let top = 0;
    for (const c of this.playerChamps.get(playerId) ?? [])
      top = Math.max(top, this.get(this.prof, `${playerId}|${c}`, before, YEAR_DAYS).games);
    this.topCache.set(key, top);
    return top;
  }

  /** 選手近一年的整體勝率，算 Main 用；沒有比賽時為 null。 */
  playerWinRate(playerId: string, beforeMs: number): number | null {
    const before = dayOf(beforeMs);
    let games = 0;
    let wins = 0;
    for (const c of this.playerChamps.get(playerId) ?? []) {
      const s = this.get(this.prof, `${playerId}|${c}`, before, YEAR_DAYS);
      games += s.games;
      wins += s.wins;
    }
    return games > 0 ? wins / games : null;
  }

  /** 選手近一年用最多局的英雄（同局數取勝場多的），算 Signature 用；每位選手最多一隻。 */
  mostPlayed(playerId: string, beforeMs: number): string | null {
    const before = dayOf(beforeMs);
    let best: string | null = null;
    let bestStat = EMPTY;
    for (const c of [...(this.playerChamps.get(playerId) ?? [])].sort()) {
      const s = this.get(this.prof, `${playerId}|${c}`, before, YEAR_DAYS);
      if (s.games > bestStat.games || (s.games === bestStat.games && s.wins > bestStat.wins)) {
        best = c;
        bestStat = s;
      }
    }
    return bestStat.games > 0 ? best : null;
  }

  private slot(
    role: Role,
    championId: string,
    player: LineupPlayer | null,
    before: number,
  ): SlotValue {
    const champ = this.get(this.champRole, `${role}|${championId}`, before, CHAMP_DAYS);
    const gold = this.get(this.champRole, `${role}|${championId}`, before, GOLD_DAYS);
    const usage = player
      ? this.get(this.prof, `${player.playerId}|${championId}`, before, YEAR_DAYS)
      : EMPTY;
    const lead = player
      ? this.get(this.laneLead, `${player.playerId}|${championId}`, before, YEAR_DAYS)
      : EMPTY;
    const all = player ? this.get(this.player, player.playerId, before, YEAR_DAYS) : EMPTY;
    return {
      role,
      championId,
      playerId: player?.playerId ?? null,
      games: usage.games,
      wins: usage.wins,
      laneWins: lead.wins,
      laneGames: lead.games,
      champWR: shrunk(champ.wins, champ.games, 10),
      champGD: gold.goldGames ? gold.gold / (gold.goldGames + 10) / 1000 : 0,
      // 熟練：這隻的勝率相對選手自己的整體勝率，去掉隊伍強弱（Elo 已經算過）。
      prof:
        shrunk(usage.wins, usage.games, 5) -
        (usage.games ? (shrunk(all.wins, all.games, 10) * usage.games) / (usage.games + 10) : 0),
      profGames: Math.log1p(usage.games),
    };
  }

  /** 一隊的因素（不含對位，對位由 `features` 依雙方計算）。 */
  private side(input: SideInput, opposing: SideInput, before: number): SideFeatures {
    const roles = this.rolesOf(input, before);
    const slots = input.picks.map((id, i) =>
      this.slot(roles[i], id, input.lineup.find((p) => p.role === roles[i]) ?? null, before),
    );
    const values = Object.fromEntries(SIDE_FEATURES.map((f) => [f, 0])) as SideValues;
    for (const s of slots) {
      values.champWR += s.champWR;
      values.champGD += s.champGD;
      values.prof += s.prof;
      values.profGames += s.profGames;
    }
    for (let i = 0; i < input.picks.length; i++)
      for (let j = i + 1; j < input.picks.length; j++) {
        const s = this.get(this.duo, duoKey(input.picks[i], input.picks[j]), before, YEAR_DAYS);
        values.synergy += shrunk(s.wins, s.games, 8);
      }
    for (const id of input.bans) {
      if (!id) continue;
      let best = 0;
      for (const p of opposing.lineup) {
        const top = this.topGames(p.playerId, before);
        if (top === 0) continue;
        best = Math.max(
          best,
          this.get(this.prof, `${p.playerId}|${id}`, before, YEAR_DAYS).games / top,
        );
      }
      values.bans += best;
    }
    return { values, slots };
  }

  /** 雙方因素與五路對位。`before` 會取到當天開始，同一天的比賽互相看不到。 */
  features(blue: SideInput, red: SideInput, beforeMs: number) {
    const before = dayOf(beforeMs);
    const b = this.side(blue, red, before);
    const r = this.side(red, blue, before);
    const matchups: MatchupValue[] = [];
    for (const role of ROLES) {
      const x = b.slots.find((s) => s.role === role);
      const y = r.slots.find((s) => s.role === role);
      if (!x || !y) continue;
      const s = this.get(this.lane, `${role}|${x.championId}|${y.championId}`, before, YEAR_DAYS);
      const v = shrunk(s.wins, s.games, 5);
      b.values.lane += v;
      r.values.lane -= v;
      matchups.push({
        role,
        games: s.games,
        blueWins: s.wins,
        goldDiff15: s.goldGames ? s.gold / s.goldGames : null,
      });
    }
    return { blue: b, red: r, matchups };
  }
}

const duoKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** 模型輸入：藍方 − 紅方，加上 Elo、藍方常數、先手（順序同 WIN_FEATURES）。 */
export function modelInput(
  eloLogit: number,
  blueFirst: boolean,
  blue: SideValues,
  red: SideValues,
): number[] {
  return [
    eloLogit,
    1,
    blueFirst ? 1 : -1,
    blue.champWR - red.champWR,
    blue.champGD - red.champGD,
    blue.prof - red.prof,
    blue.profGames - red.profGames,
    blue.lane - red.lane,
    blue.synergy - red.synergy,
    blue.bans - red.bans,
  ];
}
