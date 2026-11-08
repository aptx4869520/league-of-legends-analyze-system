/**
 * 資料模式（ADR-001）。所有比賽狀態都必須帶此標示，UI 不得隱藏。
 */
export const DATA_MODES = ["live", "delayed", "manual", "simulated", "historical"] as const;

export type DataMode = (typeof DATA_MODES)[number];

export const DATA_MODE_LABELS: Record<DataMode, string> = {
  // 介面標示用英文（使用者 2026-11-05：狀態、選單等介面文字改英文）。
  live: "Live",
  delayed: "Delayed",
  manual: "Manual",
  simulated: "Simulated",
  historical: "Post-game",
};

/**
 * 依比賽狀態顯示資料模式：賽程匯入的比賽一律帶 historical，還沒打完就標 Post-game 會誤導
 * （使用者 2026-11-06 發現未開打的四強標著 Post-game），未結束時改標 Imported，模式仍然看得到。
 */
export function dataModeLabel(mode: DataMode, status: string): string {
  return mode === "historical" && status !== "completed" ? "Imported" : DATA_MODE_LABELS[mode];
}

/**
 * 資料模式的懸停說明（使用者 2026-11-08：Delayed 放在開賽時間旁容易被讀成「比賽延期」，
 * 改成只顯示圖示、名稱與說明懸停出現）。「名稱：說明」。
 */
export function dataModeDescription(mode: DataMode, status: string): string {
  const detail: Record<DataMode, string> = {
    live: "即時資料。",
    delayed: "比分來自 lolesports 網站，會比轉播慢一些；不是比賽延期。",
    manual: "手動輸入的資料。",
    simulated: "模擬資料，不是真實比賽結果。",
    historical:
      status === "completed"
        ? "賽後的最終結果。"
        : "從賽程匯入，比賽還沒結束，比分以之後的更新為準。",
  };
  return `${dataModeLabel(mode, status)}：${detail[mode]}`;
}

export function isDataMode(value: unknown): value is DataMode {
  return typeof value === "string" && (DATA_MODES as readonly string[]).includes(value);
}
