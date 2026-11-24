import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * 教練職稱對照（使用者 2026-11-10，ADR-366）：教練名單只記 role＝coach，分不出誰是總教練；
 * 教練同步另把 Leaguepedia 的 Role 原文（Head Coach、Coach、Strategic Coach…）存成「隊伍|選手 → 職稱」。
 * 不改資料表；檔案在 data/（不進版控），沒有檔案時照原本順序。
 */
export const staffTitlesFile = () => path.join(process.cwd(), "data", "staff-titles.json");

export type StaffTitles = Record<string, string>;

export const staffTitleKey = (teamId: string, playerId: string) => `${teamId}|${playerId}`;

export function readStaffTitles(file = staffTitlesFile()): StaffTitles {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as StaffTitles;
  } catch {
    return {};
  }
}

export function writeStaffTitles(titles: StaffTitles, file = staffTitlesFile()): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(titles, null, 1));
}

/** 排序用：總教練最前，其次一般教練，其他職稱（策略、助理、定位等）最後；沒有職稱的排在一般教練之後。 */
export function coachRank(title: string | undefined): number {
  if (!title) return 2;
  const t = title.toLowerCase();
  if (t.includes("head coach")) return 0;
  if (t.trim() === "coach") return 1;
  return 3;
}

/** 轉會紀錄的一筆（data/roster-changes.json 的 changes）。 */
export interface StaffChange {
  date: string;
  player: string;
  team: string;
  direction: string;
  role: string;
}

/**
 * 從轉會紀錄推最新職稱（ADR-366）：Players 表的 Role 多半只寫 Coach，轉會紀錄才有 Head Coach、Interim Head Coach。
 * 每位教練取他在該隊「最新一天」的加入職稱；同一天有職稱相同的加入和離隊（例如續約或卸任紀錄成對）時無法判斷，
 * 不採用那一天。回傳「Leaguepedia 隊名|選手頁名 → 職稱」。
 */
export function titlesFromChanges(changes: readonly StaffChange[]): Map<string, string> {
  const byKey = new Map<string, StaffChange[]>();
  for (const c of changes) {
    if (!/coach/i.test(c.role)) continue;
    const k = `${c.team}|${c.player}`;
    const list = byKey.get(k) ?? [];
    list.push(c);
    byKey.set(k, list);
  }
  const out = new Map<string, string>();
  for (const [k, list] of byKey) {
    const latest = list.reduce((m, c) => (c.date > m ? c.date : m), "");
    const day = list.filter((c) => c.date === latest);
    const joins = day.filter((c) => c.direction.toLowerCase() === "join");
    const leaves = new Set(
      day.filter((c) => c.direction.toLowerCase() === "leave").map((c) => c.role),
    );
    const join = joins.find((c) => !leaves.has(c.role));
    if (join) out.set(k, join.role);
  }
  return out;
}
