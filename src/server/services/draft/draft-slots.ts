import type Database from "better-sqlite3";
import { getDatabase } from "@/server/db/client";

/**
 * 英雄 × BP 順位（使用者 2026-11-23，ADR-505：賽事 Champions 表格可切換成熱圖）。
 * 欄位依職業賽 BP 流程分成：第一輪禁用、第 1 手、第 2–3 手、第 4–5 手、第 6 手、第二輪禁用、第 7 手、第 8–9 手、第 10 手
 * （藍紅交替，同一方連續兩手合成一格）。只算有 BP 順序紀錄（draft_action）的局。
 */
export const DRAFT_SLOTS = [
  "Ban 1",
  "P1",
  "P2–3",
  "P4–5",
  "P6",
  "Ban 2",
  "P7",
  "P8–9",
  "P10",
] as const;
export const BAN_SLOTS = new Set([0, 5]);

/** 第 n 手選角（1–10）屬於哪一欄。 */
const PICK_SLOT: Record<number, number> = {
  1: 1,
  2: 2,
  3: 2,
  4: 3,
  5: 3,
  6: 4,
  7: 6,
  8: 7,
  9: 7,
  10: 8,
};

export interface DraftAction {
  gameId: string;
  seq: number;
  type: "pick" | "ban";
  championId: string;
}

export interface DraftSlotRow {
  championId: string;
  /** 每一欄的次數，順序同 DRAFT_SLOTS。 */
  counts: number[];
  total: number;
}

export interface DraftSlotHeat {
  games: number;
  rows: DraftSlotRow[];
}

/**
 * 把 BP 動作換算成英雄 × 欄位的次數。禁用依出現在第幾個禁用動作分兩輪（前 6 個是第一輪）；
 * 選角依該局第幾手。依總次數排序，取前 limit 隻。
 */
export function countDraftSlots(actions: readonly DraftAction[], limit = 20): DraftSlotHeat {
  const byGame = new Map<string, DraftAction[]>();
  for (const a of actions) {
    const list = byGame.get(a.gameId) ?? [];
    list.push(a);
    byGame.set(a.gameId, list);
  }
  const counts = new Map<string, number[]>();
  for (const list of byGame.values()) {
    list.sort((a, b) => a.seq - b.seq);
    let bans = 0;
    let picks = 0;
    for (const a of list) {
      const slot = a.type === "ban" ? (++bans <= 6 ? 0 : 5) : PICK_SLOT[++picks];
      if (slot === undefined) continue;
      const row = counts.get(a.championId) ?? Array<number>(DRAFT_SLOTS.length).fill(0);
      row[slot]++;
      counts.set(a.championId, row);
    }
  }
  const rows = [...counts.entries()]
    .map(([championId, c]) => ({ championId, counts: c, total: c.reduce((s, v) => s + v, 0) }))
    .sort((a, b) => b.total - a.total || a.championId.localeCompare(b.championId))
    .slice(0, limit);
  return { games: byGame.size, rows };
}

/** 指定賽事（與年份）所有已記錄 BP 順序的局。 */
export function draftSlotHeat(
  filter: { competitionId: string; year: number | null },
  limit = 20,
  db: Database.Database = getDatabase(),
): DraftSlotHeat {
  const rows = db
    .prepare(
      `SELECT d.game_id AS gameId, d.seq, d.type, d.champion_id AS championId
         FROM draft_action d JOIN game g ON g.id = d.game_id JOIN series s ON s.id = g.series_id
        WHERE s.competition_id = ? AND (? IS NULL OR substr(s.scheduled_at, 1, 4) = ?)
          AND d.champion_id IS NOT NULL`,
    )
    .all(
      filter.competitionId,
      filter.year,
      filter.year === null ? null : String(filter.year),
    ) as DraftAction[];
  return countDraftSlots(rows, limit);
}
