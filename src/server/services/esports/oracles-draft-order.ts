/**
 * 用 Oracle's Elixir CSV 補本機對局的 20 手 BP 順序（ADR-109）。
 * CSV 隊伍列的 ban1–5、pick1–5 是各隊的先後順序，firstPick 標出先手方；雙方照職業賽 20 步交錯後就是實際順序。
 * 只補還沒有 `draft_action` 的對局：使用者提供的順序（ADR-073）與 BP 頁手動紀錄不會被覆蓋。
 * 選用必須和本機賽後出場的英雄完全相同才寫入，避免對錯局。
 */
import type Database from "better-sqlite3";
import { proSteps } from "@/lib/draft/next-pick";
import type { DraftSide, DraftType } from "@/lib/draft/rules";
import { championResolver } from "@/server/providers/oracles-elixir/adapter";
import { parseCsv } from "@/server/providers/oracles-elixir/csv";
import { createLocalGameMatcher, createTeamResolver } from "./oracles-enrich";

export interface DraftActionRow {
  seq: number;
  side: DraftSide;
  type: DraftType;
  championId: string | null;
}

interface SideOrder {
  bans: ReadonlyArray<string | null>;
  picks: readonly string[];
}

/** 雙方各自的順序交錯成 20 手；少一手選用時回傳 null（禁用可以空過）。 */
export function interleaveDraft(
  first: DraftSide,
  blue: SideOrder,
  red: SideOrder,
): DraftActionRow[] | null {
  if (blue.picks.length !== 5 || red.picks.length !== 5) return null;
  const used = { blue: { ban: 0, pick: 0 }, red: { ban: 0, pick: 0 } };
  const lists = { blue, red };
  return proSteps(first).map((step, i) => {
    const n = used[step.side][step.type]++;
    const list = step.type === "ban" ? lists[step.side].bans : lists[step.side].picks;
    return { seq: i + 1, side: step.side, type: step.type, championId: list[n] ?? null };
  });
}

/** Fearless 在這之前沒有職業賽事使用；更早的 Bo2、Bo3 英雄不重複只是碰巧。 */
const FEARLESS_FROM = "2025-01-01";

/** 同系列賽至少兩局、且雙方選過的英雄沒有重複，就是 Fearless。 */
export function isFearlessSeries(games: ReadonlyArray<readonly string[]>): boolean {
  if (games.length < 2) return false;
  const all = games.flat();
  return new Set(all).size === all.length;
}

export interface DraftOrderPreview {
  oeGames: number;
  matchedGames: number;
  unmatchedGames: number;
  alreadyRecorded: number;
  /** 選用缺欄、英雄名稱對不上或與本機出場不同。 */
  rejected: Record<"missingPicks" | "unknownChampion" | "lineupMismatch", number>;
  redFirst: number;
  inserts: Array<{ gameId: string; actions: DraftActionRow[] }>;
}

export function previewDraftOrder(
  db: Database.Database,
  texts: readonly string[],
  champions: Array<{ id: string; slug: string }>,
): DraftOrderPreview {
  const resolveTeam = createTeamResolver(db);
  const matchLocal = createLocalGameMatcher(db);
  const resolveChampion = championResolver(champions);
  const recorded = new Set(
    (
      db.prepare("SELECT DISTINCT game_id AS id FROM draft_action").all() as Array<{ id: string }>
    ).map((r) => r.id),
  );
  const lineup = db.prepare(
    `SELECT champion_id AS c FROM game_participant
     WHERE game_id = ? AND team_id = ? AND champion_id IS NOT NULL`,
  );
  const out: DraftOrderPreview = {
    oeGames: 0,
    matchedGames: 0,
    unmatchedGames: 0,
    alreadyRecorded: 0,
    rejected: { missingPicks: 0, unknownChampion: 0, lineupMismatch: 0 },
    redFirst: 0,
    inserts: [],
  };
  const games = new Map<string, Record<string, Record<string, string>>>();
  for (const text of texts)
    for (const r of parseCsv(text).rows) {
      if (r.position !== "team" || !r.gameid || (r.side !== "Blue" && r.side !== "Red")) continue;
      const g = games.get(r.gameid) ?? {};
      g[r.side] = r;
      games.set(r.gameid, g);
    }
  out.oeGames = games.size;
  const cols = (row: Record<string, string>, prefix: string) =>
    [1, 2, 3, 4, 5].map((i) => row[`${prefix}${i}`]?.trim() ?? "");
  for (const g of games.values()) {
    if (!g.Blue || !g.Red) continue;
    const blue = resolveTeam(g.Blue.teamname)?.id;
    const red = resolveTeam(g.Red.teamname)?.id;
    if (!blue || !red) continue;
    const gameId = matchLocal(blue, red, g.Blue.date);
    if (!gameId) {
      out.unmatchedGames++;
      continue;
    }
    out.matchedGames++;
    if (recorded.has(gameId)) {
      out.alreadyRecorded++;
      continue;
    }
    const names = { blue: cols(g.Blue, "pick"), red: cols(g.Red, "pick") };
    if ([...names.blue, ...names.red].some((n) => !n)) {
      out.rejected.missingPicks++;
      continue;
    }
    const picks = { blue: names.blue.map(resolveChampion), red: names.red.map(resolveChampion) };
    if ([...picks.blue, ...picks.red].some((id) => !id)) {
      out.rejected.unknownChampion++;
      continue;
    }
    const same = (teamId: string, ids: Array<string | null>) => {
      const local = (lineup.all(gameId, teamId) as Array<{ c: string }>).map((r) => r.c).sort();
      return local.length === 5 && [...ids].sort().join() === local.join();
    };
    if (!same(blue, picks.blue) || !same(red, picks.red)) {
      out.rejected.lineupMismatch++;
      continue;
    }
    // firstPick 空白的舊資料沒有先手與選邊分開的制度，一律藍方先手。
    const first: DraftSide = g.Red.firstPick === "1" ? "red" : "blue";
    if (first === "red") out.redFirst++;
    const bans = (row: Record<string, string>) =>
      cols(row, "ban").map((n) => (n ? resolveChampion(n) : null));
    const actions = interleaveDraft(
      first,
      { bans: bans(g.Blue), picks: picks.blue as string[] },
      { bans: bans(g.Red), picks: picks.red as string[] },
    );
    if (actions) out.inserts.push({ gameId, actions });
  }
  return out;
}

/** 單一交易寫入，並依整個系列賽重新判斷規則（打到第二局才分得出是不是 Fearless）。 */
export function applyDraftOrder(db: Database.Database, preview: DraftOrderPreview) {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id)
     VALUES (?, ?, ?, ?, ?, 'standard-v1')`,
  );
  return db.transaction(() => {
    let inserted = 0;
    for (const { gameId, actions } of preview.inserts)
      for (const a of actions)
        inserted += insert.run(gameId, a.seq, a.side, a.type, a.championId).changes;
    const rows = db
      .prepare(
        `SELECT g.series_id AS s, g.id AS g, gp.champion_id AS c
         FROM game_participant gp JOIN game g ON g.id = gp.game_id
         JOIN series ser ON ser.id = g.series_id
         WHERE gp.champion_id IS NOT NULL AND g.id IN (SELECT game_id FROM draft_action)
           AND ser.scheduled_at >= '${FEARLESS_FROM}'`,
      )
      .all() as Array<{ s: string; g: string; c: string }>;
    const bySeries = new Map<string, Map<string, string[]>>();
    for (const r of rows) {
      const games = bySeries.get(r.s) ?? new Map<string, string[]>();
      games.set(r.g, [...(games.get(r.g) ?? []), r.c]);
      bySeries.set(r.s, games);
    }
    const mark = db.prepare(
      `UPDATE draft_action SET ruleset_id = 'fearless-v1'
       WHERE ruleset_id = 'standard-v1'
         AND game_id IN (SELECT id FROM game WHERE series_id = ?)`,
    );
    let fearlessSeries = 0;
    for (const [seriesId, games] of bySeries)
      if (isFearlessSeries([...games.values()])) {
        fearlessSeries++;
        mark.run(seriesId);
      }
    return { inserted, fearlessSeries };
  })();
}
