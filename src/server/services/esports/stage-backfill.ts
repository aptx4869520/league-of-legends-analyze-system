/**
 * 回填舊年份國際賽的階段（使用者 2026-11-06）：Oracle's Elixir 匯入的系列賽沒有 stage，
 * 由 Leaguepedia `MatchSchedule` 依「時間＋兩隊」對回本機系列賽，只補空白的 stage。
 * 不走 import:leaguepedia：那支會以 Leaguepedia 的 ID 建立另一套系列賽，和 OE 的資料重複。
 */
import { teamNameKey } from "@/lib/esports/placements";
import type { TeamRename } from "@/server/providers/leaguepedia/results";
import { expandTeamNames } from "./tournament-results";

/** MatchSchedule 的一列（欄位名稱同 Cargo 別名）。 */
export type ScheduleRow = Record<string, string | null | undefined>;

export interface LocalSeries {
  id: string;
  team1Id: string | null;
  team2Id: string | null;
  scheduledAt: string;
  team1Score: number | null;
  team2Score: number | null;
}

export interface StageUpdate {
  seriesId: string;
  stage: string;
}

export interface StageMatchResult {
  updates: StageUpdate[];
  /** 同一對隊伍在這段時間有多場、比分又都對不上：分不出是哪一場，不寫入。 */
  conflicts: Array<{ seriesId: string; lp: string; lpScore: string; localScore: string }>;
  /** 只有這一場可對、但比分不同：多半是本機比分不完整（OE 缺局數），階段照補，列出來供檢查。 */
  scoreDiffs: Array<{ seriesId: string; lp: string; lpScore: string; localScore: string }>;
  /** Leaguepedia 有、本機對不到（本機可能沒有這場，例如加賽）。 */
  unmatchedRemote: string[];
  /** 本機有、Leaguepedia 對不到；stage 維持空白。 */
  unmatchedLocal: string[];
  /** 對不到本機任何隊伍的隊名。 */
  unknownTeams: string[];
}

/** 本機與來源的時間可能差一些（OE 的時間不一定是開賽時間），超過這個範圍就不算同一場。 */
const WINDOW_MS = 36 * 3600 * 1000;

/** 去掉隊名的括號說明與賽區後綴（Rogue (European Team)、Evil Geniuses.NA）。 */
const stripNote = (name: string) => name.replace(/\s*\(.*\)\s*$/, "").replace(/\.[A-Z]{2,3}$/, "");
const str = (v: string | null | undefined) => (v ?? "").trim();
const parseAt = (v: string) => Date.parse(`${v.trim().replace(" ", "T")}Z`);
const score = (v: string | null | undefined) => {
  const n = Number(str(v));
  return str(v) === "" || Number.isNaN(n) ? null : n;
};

/** 階段名稱：與 Leaguepedia 匯入相同的格式（子頁 · 輪次；只有主頁時就是輪次）。 */
export function stageOfRow(row: ScheduleRow, page: string): string | null {
  const round = str(row.Round) || str(row.Tab);
  if (!round) return null;
  const overview = str(row.OverviewPage);
  const prefix = `${page}/`;
  const sub = overview.startsWith(prefix) ? overview.slice(prefix.length) : "";
  return sub ? `${sub} · ${round}` : round;
}

/**
 * 對應規則：兩隊都要對上（沿改名紀錄展開隊名）、時間在 36 小時內；同一對有多場時優先比分相同、再取時間最近。
 * 一場本機系列賽只會被用一次。比分不同時：只有這一場可對就照補（列在 scoreDiffs），多場可選才不寫入（conflicts）。
 */
export function matchStages(
  rows: readonly ScheduleRow[],
  page: string,
  local: readonly LocalSeries[],
  teamNames: ReadonlyMap<string, readonly string[]>,
  renames: readonly TeamRename[],
): StageMatchResult {
  const idsByKey = new Map<string, Set<string>>();
  for (const [id, names] of teamNames) {
    for (const n of names) {
      const key = teamNameKey(n);
      if (!key) continue;
      if (!idsByKey.has(key)) idsByKey.set(key, new Set());
      idsByKey.get(key)!.add(id);
    }
  }
  const unknown = new Set<string>();
  const idsOf = (name: string) => {
    const out = new Set<string>();
    for (const key of expandTeamNames([name, stripNote(name)], renames))
      for (const id of idsByKey.get(key) ?? []) out.add(id);
    if (out.size === 0) unknown.add(name);
    return out;
  };

  const result: StageMatchResult = {
    updates: [],
    conflicts: [],
    scoreDiffs: [],
    unmatchedRemote: [],
    unmatchedLocal: [],
    unknownTeams: [],
  };
  const free = new Set(local.map((s) => s.id));
  const sorted = [...rows].sort((a, b) => str(a.At).localeCompare(str(b.At)));
  for (const row of sorted) {
    const t1 = idsOf(str(row.Team1));
    const t2 = idsOf(str(row.Team2));
    const at = parseAt(str(row.At));
    const s1 = score(row.S1);
    const s2 = score(row.S2);
    const label = `${str(row.At)} ${str(row.Team1)} v ${str(row.Team2)}`;
    const candidates = local
      .filter((s) => free.has(s.id) && s.team1Id && s.team2Id)
      .flatMap((s) => {
        const straight = t1.has(s.team1Id!) && t2.has(s.team2Id!);
        const swapped = t1.has(s.team2Id!) && t2.has(s.team1Id!);
        const gap = Math.abs(Date.parse(s.scheduledAt) - at);
        if ((!straight && !swapped) || !(gap <= WINDOW_MS)) return [];
        const mine = straight ? [s.team1Score, s.team2Score] : [s.team2Score, s.team1Score];
        const known = s1 !== null && s2 !== null && mine[0] !== null && mine[1] !== null;
        return [{ s, gap, known, same: known && mine[0] === s1 && mine[1] === s2, mine }];
      })
      .sort((a, b) => Number(b.same) - Number(a.same) || a.gap - b.gap);
    const hit = candidates[0];
    if (!hit) {
      result.unmatchedRemote.push(label);
      continue;
    }
    free.delete(hit.s.id);
    if (hit.known && !hit.same) {
      const diff = {
        seriesId: hit.s.id,
        lp: label,
        lpScore: `${s1}-${s2}`,
        localScore: `${hit.mine[0]}-${hit.mine[1]}`,
      };
      if (candidates.length > 1) {
        result.conflicts.push(diff);
        continue;
      }
      result.scoreDiffs.push(diff);
    }
    const stage = stageOfRow(row, page);
    if (stage) result.updates.push({ seriesId: hit.s.id, stage });
    else result.unmatchedRemote.push(`${label}（來源沒有輪次）`);
  }
  result.unmatchedLocal = [...free];
  result.unknownTeams = [...unknown];
  return result;
}
