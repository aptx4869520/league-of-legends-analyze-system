/** LIVE 右欄放陣容預測的位置（server 頁面也要用，不能從 client 元件匯入）。 */
export const COMPS_SLOT_ID = "bp-comps-slot";

/**
 * BP 頁雙方各自的陣容預測位置（使用者 2026-11-10，ADR-296）：讀轉播在「最近一手」下方、手動模式在兩側隊伍面板下方。
 * 中間欄已經有預測、Signature、Soloq，兩側下方是空的。
 */
export const compsSideSlotId = (side: "blue" | "red") => `bp-comps-${side}`;
