/**
 * BP 頁「Records」分頁（ADR-459）：選定隊伍近期對局的 BP（禁用、依路線的選用、選角順位、藍紅方、先後選）。
 * 資料全部來自本機資料庫：`draft_action`（順序）、`game_participant`（路線）、`game_team_stat.bans_json`（沒有順序時的禁用）。
 * 選邊權（First Selection）資料庫沒有記錄，依賽制推算：第 2 局起由前一局敗方取得；第 1 局不明。
 */
import type Database from "better-sqlite3";
import type { DataMode } from "@/lib/domain/data-mode";
import { getDatabase } from "@/server/db/client";

export const RECORD_ROLES = ["top", "jungle", "mid", "bot", "support"] as const;
export type RecordRole = (typeof RECORD_ROLES)[number];

/**
 * 選角順位（1–7）：十手選用依序是 先1、後2、後2、先3、先3、後4、（第二輪禁用）、後5、先6、先6、後7。
 * 金色數字標的是「第幾輪」，所以同一輪的兩手數字相同。
 */
const PICK_TURNS = [1, 2, 2, 3, 3, 4, 5, 6, 6, 7] as const;

export interface RecordPick {
  championId: string;
  /** 選角順位 1–7；這局沒有順序資料時為 null。 */
  turn: number | null;
}

export interface RecordSide {
  teamId: string;
  code: string;
  side: "blue" | "red";
  /** 先選（第一手選用）；沒有順序資料時為 null。 */
  firstPick: boolean | null;
  /** 推算的選邊權（前一局敗方）；第 1 局或前一局沒有結果時為 null。 */
  priority: boolean | null;
  /** 依禁用順序；沒有禁用的位置為 null。 */
  bans: Array<string | null>;
  picks: Record<RecordRole, RecordPick | null>;
}

export interface RecordGame {
  id: string;
  ordinal: number;
  durationS: number | null;
  winnerId: string | null;
  dataMode: DataMode;
  /** 有沒有 `draft_action` 的完整順序（沒有時只有禁用與選用，沒有順位與先後選）。 */
  orderKnown: boolean;
  us: RecordSide;
  them: RecordSide;
}

export interface RecordSeries {
  id: string;
  scheduledAt: string;
  competitionId: string;
  competitionCode: string;
  stage: string | null;
  patch: string | null;
  bestOf: number;
  dataMode: DataMode;
  /** 依 team1／team2 原順序（比照截圖：BLG 3-1 T1）。 */
  left: { id: string; code: string; score: number | null };
  right: { id: string; code: string; score: number | null };
  games: RecordGame[];
}

export interface RecordFilters {
  teamId: string;
  competitionId?: string | null;
  season?: string | null;
  patch?: string | null;
  from?: string | null;
  to?: string | null;
  /** 最多幾場（局）；0 或 null＝不限。 */
  limit?: number | null;
}

export interface RecordOptions {
  competitions: Array<{ id: string; code: string; name: string; season: string | null }>;
  seasons: string[];
  patches: string[];
}

export interface RecordSummary {
  games: number;
  wins: number;
  avgDurationS: number | null;
  blue: number;
  firstPick: number;
  /** 有順序資料的場數（先後選的分母）。 */
  orderKnown: number;
  /** 推算有選邊權的場數，以及這些場次最後的結果。 */
  priority: { games: number; blue: number; red: number; first: number; second: number };
}

interface GameRow {
  id: string;
  series_id: string;
  ordinal: number;
  patch_version: string | null;
  blue_team_id: string | null;
  red_team_id: string | null;
  winner_team_id: string | null;
  started_at: string | null;
  ended_at: string | null;
  data_mode: DataMode;
  scheduled_at: string;
  competition_id: string;
  stage: string | null;
  best_of: number;
  team1_id: string | null;
  team2_id: string | null;
  team1_score: number | null;
  team2_score: number | null;
  series_mode: DataMode;
  comp_code: string;
}

const placeholders = (n: number) => Array.from({ length: n }, () => "?").join(",");

function durationOf(r: GameRow): number | null {
  if (!r.started_at || !r.ended_at) return null;
  const s = (Date.parse(r.ended_at) - Date.parse(r.started_at)) / 1000;
  // 開始時間有些是排程時間：太短或太長都視為不可靠。
  return Number.isFinite(s) && s > 600 && s < 4 * 3600 ? Math.round(s) : null;
}

/** 這隊所有已完成、有雙方隊伍的對局（依篩選），新到舊。 */
function gameRows(db: Database.Database, f: RecordFilters): GameRow[] {
  const where = [
    "g.status = 'completed'",
    "(g.blue_team_id = ? OR g.red_team_id = ?)",
    "g.blue_team_id IS NOT NULL AND g.red_team_id IS NOT NULL",
  ];
  const args: Array<string | number> = [f.teamId, f.teamId];
  if (f.competitionId) {
    where.push("s.competition_id = ?");
    args.push(f.competitionId);
  }
  if (f.season) {
    where.push("substr(s.scheduled_at, 1, 4) = ?");
    args.push(f.season);
  }
  if (f.patch) {
    where.push("g.patch_version = ?");
    args.push(f.patch);
  }
  if (f.from) {
    where.push("substr(s.scheduled_at, 1, 10) >= ?");
    args.push(f.from);
  }
  if (f.to) {
    where.push("substr(s.scheduled_at, 1, 10) <= ?");
    args.push(f.to);
  }
  const limit = f.limit && f.limit > 0 ? `LIMIT ${Math.floor(f.limit)}` : "";
  return db
    .prepare(
      `SELECT g.id, g.series_id, g.ordinal, g.patch_version, g.blue_team_id, g.red_team_id, g.winner_team_id,
              g.started_at, g.ended_at, g.data_mode, s.scheduled_at, s.competition_id, s.stage, s.best_of,
              s.team1_id, s.team2_id, s.team1_score, s.team2_score, s.data_mode AS series_mode, c.code AS comp_code
         FROM game g JOIN series s ON s.id = g.series_id JOIN competition c ON c.id = s.competition_id
        WHERE ${where.join(" AND ")}
        ORDER BY s.scheduled_at DESC, g.ordinal DESC ${limit}`,
    )
    .all(...args) as GameRow[];
}

/** 篩選列的選項：這隊打過的賽事、年份、版本（不受其他篩選影響，避免選項互相卡死）。 */
export function recordOptions(teamId: string, db = getDatabase()): RecordOptions {
  const comps = db
    .prepare(
      `SELECT c.id, c.code, c.name, c.season, MAX(s.scheduled_at) AS last
         FROM series s JOIN competition c ON c.id = s.competition_id JOIN game g ON g.series_id = s.id
        WHERE g.status = 'completed' AND (g.blue_team_id = ? OR g.red_team_id = ?)
        GROUP BY c.id ORDER BY last DESC`,
    )
    .all(teamId, teamId) as Array<{
    id: string;
    code: string;
    name: string;
    season: string | null;
  }>;
  const seasons = (
    db
      .prepare(
        `SELECT DISTINCT substr(s.scheduled_at, 1, 4) AS y
           FROM series s JOIN game g ON g.series_id = s.id
          WHERE g.status = 'completed' AND (g.blue_team_id = ? OR g.red_team_id = ?) ORDER BY y DESC`,
      )
      .all(teamId, teamId) as Array<{ y: string }>
  ).map((r) => r.y);
  const patches = (
    db
      .prepare(
        `SELECT g.patch_version AS p, MAX(g.started_at) AS last FROM game g
          WHERE g.status = 'completed' AND g.patch_version IS NOT NULL AND (g.blue_team_id = ? OR g.red_team_id = ?)
          GROUP BY g.patch_version ORDER BY last DESC`,
      )
      .all(teamId, teamId) as Array<{ p: string }>
  ).map((r) => r.p);
  return {
    competitions: comps.map(({ id, code, name, season }) => ({ id, code, name, season })),
    seasons,
    patches,
  };
}

export function bpRecords(
  f: RecordFilters,
  db = getDatabase(),
): { series: RecordSeries[]; summary: RecordSummary } {
  const rows = gameRows(db, f);
  const ids = rows.map((r) => r.id);
  const codes = new Map<string, string>();
  const actions = new Map<
    string,
    Array<{ seq: number; side: string; type: string; c: string | null }>
  >();
  const participants = new Map<string, Array<{ team: string; role: RecordRole; c: string }>>();
  const banLists = new Map<string, string[]>();
  // 前一局（推算選邊權用）：篩選可能只留下系列賽的後幾局，所以另外查。
  const previous = new Map<string, string | null>();
  for (let i = 0; i < ids.length; i += 400) {
    const chunk = ids.slice(i, i + 400);
    const ph = placeholders(chunk.length);
    for (const a of db
      .prepare(
        `SELECT game_id AS g, seq, side, type, champion_id AS c FROM draft_action WHERE game_id IN (${ph}) ORDER BY seq`,
      )
      .all(...chunk) as Array<{
      g: string;
      seq: number;
      side: string;
      type: string;
      c: string | null;
    }>) {
      const list = actions.get(a.g) ?? [];
      list.push(a);
      actions.set(a.g, list);
    }
    for (const p of db
      .prepare(
        `SELECT game_id AS g, team_id AS team, role, champion_id AS c FROM game_participant
          WHERE game_id IN (${ph}) AND champion_id IS NOT NULL`,
      )
      .all(...chunk) as Array<{ g: string; team: string; role: RecordRole; c: string }>) {
      const list = participants.get(p.g) ?? [];
      list.push(p);
      participants.set(p.g, list);
    }
    for (const t of db
      .prepare(
        `SELECT game_id AS g, team_id AS team, bans_json FROM game_team_stat WHERE game_id IN (${ph})`,
      )
      .all(...chunk) as Array<{ g: string; team: string; bans_json: string }>) {
      try {
        banLists.set(`${t.g}|${t.team}`, JSON.parse(t.bans_json) as string[]);
      } catch {
        // 壞掉的 JSON 當作沒有禁用。
      }
    }
  }
  const seriesIds = [...new Set(rows.map((r) => r.series_id))];
  for (let i = 0; i < seriesIds.length; i += 400) {
    const chunk = seriesIds.slice(i, i + 400);
    for (const g of db
      .prepare(
        `SELECT series_id AS s, ordinal, winner_team_id AS w, status FROM game WHERE series_id IN (${placeholders(chunk.length)})`,
      )
      .all(...chunk) as Array<{ s: string; ordinal: number; w: string | null; status: string }>)
      previous.set(`${g.s}|${g.ordinal}`, g.status === "completed" ? g.w : null);
  }
  const teamIds = new Set<string>();
  for (const r of rows) {
    for (const t of [r.blue_team_id, r.red_team_id, r.team1_id, r.team2_id]) if (t) teamIds.add(t);
  }
  const allTeams = [...teamIds];
  for (let i = 0; i < allTeams.length; i += 400) {
    const chunk = allTeams.slice(i, i + 400);
    for (const t of db
      .prepare(`SELECT id, code FROM team WHERE id IN (${placeholders(chunk.length)})`)
      .all(...chunk) as Array<{ id: string; code: string }>)
      codes.set(t.id, t.code);
  }

  const summary: RecordSummary = {
    games: 0,
    wins: 0,
    avgDurationS: null,
    blue: 0,
    firstPick: 0,
    orderKnown: 0,
    priority: { games: 0, blue: 0, red: 0, first: 0, second: 0 },
  };
  let durationSum = 0;
  let durationN = 0;
  const bySeries = new Map<string, RecordSeries>();

  for (const r of rows) {
    const usSide: "blue" | "red" = r.blue_team_id === f.teamId ? "blue" : "red";
    const themId = (usSide === "blue" ? r.red_team_id : r.blue_team_id)!;
    const acts = actions.get(r.id) ?? [];
    const pickActs = acts.filter((a) => a.type === "pick");
    const orderKnown = pickActs.length === 10;
    const firstSide = orderKnown ? pickActs[0].side : null;
    const turnOf = new Map<string, number>();
    if (orderKnown)
      pickActs.forEach((a, i) => a.c && turnOf.set(`${a.side}|${a.c}`, PICK_TURNS[i]));
    // 前一局敗方取得選邊權（第 1 局不明）。
    const prevWinner = r.ordinal > 1 ? previous.get(`${r.series_id}|${r.ordinal - 1}`) : undefined;
    const priorityTeam =
      prevWinner === undefined || prevWinner === null
        ? null
        : prevWinner === f.teamId
          ? themId
          : prevWinner === themId
            ? f.teamId
            : null;

    const sideOf = (teamId: string, side: "blue" | "red"): RecordSide => {
      const banActs = acts.filter((a) => a.type === "ban" && a.side === side);
      const bans: Array<string | null> =
        banActs.length > 0 ? banActs.map((a) => a.c) : (banLists.get(`${r.id}|${teamId}`) ?? []);
      const picks = Object.fromEntries(RECORD_ROLES.map((role) => [role, null])) as Record<
        RecordRole,
        RecordPick | null
      >;
      for (const p of participants.get(r.id) ?? []) {
        if (p.team !== teamId) continue;
        picks[p.role] = { championId: p.c, turn: turnOf.get(`${side}|${p.c}`) ?? null };
      }
      return {
        teamId,
        code: codes.get(teamId) ?? teamId,
        side,
        firstPick: firstSide ? firstSide === side : null,
        priority: priorityTeam ? priorityTeam === teamId : null,
        bans: Array.from({ length: Math.max(5, bans.length) }, (_, i) => bans[i] ?? null),
        picks,
      };
    };
    const game: RecordGame = {
      id: r.id,
      ordinal: r.ordinal,
      durationS: durationOf(r),
      winnerId: r.winner_team_id,
      dataMode: r.data_mode,
      orderKnown,
      us: sideOf(f.teamId, usSide),
      them: sideOf(themId, usSide === "blue" ? "red" : "blue"),
    };

    summary.games++;
    if (r.winner_team_id === f.teamId) summary.wins++;
    if (game.durationS !== null) {
      durationSum += game.durationS;
      durationN++;
    }
    if (usSide === "blue") summary.blue++;
    if (orderKnown) {
      summary.orderKnown++;
      if (game.us.firstPick) summary.firstPick++;
    }
    if (game.us.priority) {
      const p = summary.priority;
      p.games++;
      if (usSide === "blue") p.blue++;
      else p.red++;
      if (game.us.firstPick === true) p.first++;
      if (game.us.firstPick === false) p.second++;
    }

    let s = bySeries.get(r.series_id);
    if (!s) {
      const t1 = r.team1_id ?? r.blue_team_id!;
      const t2 = r.team2_id ?? r.red_team_id!;
      s = {
        id: r.series_id,
        scheduledAt: r.scheduled_at,
        competitionId: r.competition_id,
        competitionCode: r.comp_code,
        stage: r.stage,
        patch: r.patch_version,
        bestOf: r.best_of,
        dataMode: r.series_mode,
        left: { id: t1, code: codes.get(t1) ?? t1, score: r.team1_score },
        right: { id: t2, code: codes.get(t2) ?? t2, score: r.team2_score },
        games: [],
      };
      bySeries.set(r.series_id, s);
    }
    s.games.push(game);
  }
  summary.avgDurationS = durationN > 0 ? Math.round(durationSum / durationN) : null;
  // 系列賽內依局數由小到大（截圖：第 1 局在上）；系列賽之間仍是新到舊。
  const series = [...bySeries.values()];
  for (const s of series) s.games.sort((a, b) => a.ordinal - b.ordinal);
  return { series, summary };
}
