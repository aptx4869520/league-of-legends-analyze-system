/**
 * 「賽事分段」：同一個賽事（例如 LCK 2026）依階段名稱前綴切成盃賽、Rounds 1-2 等分段，
 * 隊伍頁用來篩選數據（參考 Sheep Esports 的 Tournament 選單）。國際賽不切，整個賽事（同一年）為一段。
 */
import type { Competition } from "@/lib/domain/esports";

/** 階段「Rounds 1-2 · Week 3」→「Rounds 1-2」；國際賽或沒有階段時為 null。 */
export function splitOf(stage: string | null, kind: Competition["kind"]): string | null {
  if (kind === "international" || !stage) return null;
  const head = stage.split(" · ")[0].trim();
  return head === "" ? null : head;
}

/**
 * 網址用的鍵：`lck~2026~Rounds 1-2`、`worlds~2026`。含年份，避免歷史資料中
 * 不同年份的同名分段（例如每年的「Spring」）被合併成一段（ADR-031）。
 */
export function tournamentKey(competitionId: string, year: number, split: string | null): string {
  return split ? `${competitionId}~${year}~${split}` : `${competitionId}~${year}`;
}

export function parseTournamentKey(key: string): {
  competitionId: string;
  year: number | null;
  split: string | null;
} {
  const [competitionId, year, ...rest] = key.split("~");
  const y = Number(year);
  return {
    competitionId,
    year: Number.isInteger(y) && year !== undefined ? y : null,
    split: rest.length > 0 ? rest.join("~") : null,
  };
}

/** 顯示名稱：「LCK Rounds 1-2」、「Worlds」。 */
export function tournamentLabel(competition: Competition, split: string | null): string {
  return split ? `${competition.code} ${split}` : competition.code;
}

/** 國際賽的階段（依 Leaguepedia／OE 的 stage 名稱）：入圍賽、小組／瑞士輪、淘汰賽。 */
export const STAGE_PHASES = [
  { key: "play-in", label: "Play-In" },
  { key: "groups", label: "Groups / Swiss" },
  { key: "knockout", label: "Knockouts" },
] as const;

export function stagePhase(stage: string | null): string | null {
  if (!stage) return null;
  if (/play-?in/i.test(stage)) return "play-in";
  // 舊制小組賽標成 Day N，同分時有 Tiebreakers（2014～2022 世界賽，Leaguepedia）。
  if (/\bday \d|tiebreak/i.test(stage)) return "groups";
  if (/round \d|group|swiss/i.test(stage) && !/bracket/i.test(stage)) return "groups";
  if (/final|semi|quarter|third|bracket|playoff|knockout/i.test(stage)) return "knockout";
  return null;
}
