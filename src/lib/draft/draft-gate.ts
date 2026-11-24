/**
 * BP 開始前不寫入看板（使用者 2026-11-07，ADR-151）：BP 框還沒出來時，那塊位置是選手鏡頭或觀眾席，
 * 偶爾有一格剛好像某隻英雄。存檔裡這種誤判都只有單獨一格，當下也都沒有計時條。
 *
 * 兩個訊號任一成立就開門，之後維持開啟到清空或重新框選：
 * - 計時條連續出現：BP 進行中。
 * - 多格高信心結果連續不變：計時條已經消失（快結束才開始分享、截圖）或讀不到條的版面。
 */
export const DRAFT_GATE = {
  barTicks: 2,
  sureCount: 3,
  sureTicks: 4,
};

export interface DraftGate {
  open: boolean;
  barRun: number;
  sureRun: number;
  sureKey: string;
}

export const CLOSED_DRAFT_GATE: DraftGate = { open: false, barRun: 0, sureRun: 0, sureKey: "" };

export function nextDraftGate(
  prev: DraftGate,
  seen: {
    /** 這張畫面讀得到計時條。 */
    bar: boolean;
    /** 這張畫面高信心認出的格子（`格子=英雄`，順序固定）。 */
    sure: readonly string[];
  },
): DraftGate {
  if (prev.open) return prev;
  const barRun = seen.bar ? prev.barRun + 1 : 0;
  const enough = seen.sure.length >= DRAFT_GATE.sureCount;
  const sureKey = enough ? seen.sure.join("|") : "";
  const sureRun = enough ? (sureKey === prev.sureKey ? prev.sureRun + 1 : 1) : 0;
  return {
    open: barRun >= DRAFT_GATE.barTicks || sureRun >= DRAFT_GATE.sureTicks,
    barRun,
    sureRun,
    sureKey,
  };
}
