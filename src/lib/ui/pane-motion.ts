/**
 * ViewTogglePane 的進場動畫選項（ADR-456）。放在一般模組：伺服器元件從 "use client" 檔案匯入的值只是參照，
 * 不能當陣列用，所以清單不能放在 view-toggle.tsx。
 */
export const PANE_MOTIONS = ["flip", "wave", "blur", "ripple", "spread", "sparkle"] as const;
export type PaneMotion = (typeof PANE_MOTIONS)[number];
