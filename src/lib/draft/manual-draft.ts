/**
 * 使用者提供的 BP 順序（ADR-073）：觀賽時記下的 20 手禁選，存 `data/manual-drafts.json`，
 * 匯入資料庫 `draft_action` 後供統計與模型擬合使用（有真實順序就不用亂數近似）。純函式。
 */
import { proSteps, type DraftState } from "./next-pick";
import type { DraftSide, DraftType } from "./rules";

export interface ManualDraft {
  /** 本機系列賽 ID。 */
  seriesId: string;
  /** 第幾局（1 起）。 */
  game: number;
  /** 藍方、紅方的隊伍代碼（對本機系列賽的兩隊）。 */
  blue: string;
  red: string;
  /** 先手方（先禁、先選）。 */
  first: DraftSide;
  /** Fearless 賽制（系列賽先前對局選過的英雄不可再選）。 */
  fearless: boolean;
  /** 勝方隊伍代碼（不知道時省略）。 */
  winner?: string;
  /** 20 手，依實際順序；champion 為 Data Dragon 代稱（例如 "Akali"）。 */
  actions: Array<{ side: DraftSide; type: DraftType; champion: string }>;
  /** 紀錄來源與時間。 */
  source: "user";
  recordedAt: string;
  note?: string;
}

/** 檢查順序是否符合職業賽 20 步（依先手方換邊）、英雄不重複；回傳錯誤訊息（空陣列＝通過）。 */
export function validateManualDraft(d: ManualDraft): string[] {
  const errors: string[] = [];
  const steps = proSteps(d.first);
  if (d.actions.length !== steps.length)
    errors.push(`應有 ${steps.length} 手，實際 ${d.actions.length} 手`);
  d.actions.forEach((a, i) => {
    const s = steps[i];
    if (s && (s.side !== a.side || s.type !== a.type))
      errors.push(
        `第 ${i + 1} 手應為${s.side === "blue" ? "藍方" : "紅方"}${s.type === "ban" ? "禁用" : "選用"}，實際為${a.side === "blue" ? "藍方" : "紅方"}${a.type === "ban" ? "禁用" : "選用"}`,
      );
  });
  const seen = new Set<string>();
  for (const a of d.actions) {
    if (seen.has(a.champion)) errors.push(`${a.champion} 出現兩次`);
    seen.add(a.champion);
  }
  if (d.blue === d.red) errors.push("藍紅方隊伍相同");
  return errors;
}

/** 前 n 手之後的 BP 狀態（擬合與重播用）。 */
export function stateAfter(
  d: Pick<ManualDraft, "first" | "actions">,
  n: number,
  toId: (champion: string) => string = (c) => c,
): DraftState {
  const state = {
    blue: { bans: [] as string[], picks: [] as string[] },
    red: { bans: [] as string[], picks: [] as string[] },
    first: d.first,
  };
  for (const a of d.actions.slice(0, n))
    state[a.side][a.type === "ban" ? "bans" : "picks"].push(toId(a.champion));
  return state;
}
