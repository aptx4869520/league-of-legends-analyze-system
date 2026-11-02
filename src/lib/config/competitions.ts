/**
 * 首版支援的賽事（ADR-009、ADR-010）。
 * 新增賽事時在此加入一筆設定即可，不得在 feature 程式中寫死賽事代碼。
 */
export interface CompetitionConfig {
  /** 內部穩定 ID，不得變更。 */
  id: string;
  /** 顯示用英文名稱。 */
  name: string;
  /** 顯示用縮寫。 */
  code: string;
  kind: "league" | "international";
  region: string | null;
  /** 預設 BP 規則（`src/lib/draft/rules.ts`）；可在 BP 看板開始前切換。 */
  rulesetId?: string;
}

export const SUPPORTED_COMPETITIONS: readonly CompetitionConfig[] = [
  {
    id: "lck",
    name: "League of Legends Champions Korea",
    code: "LCK",
    kind: "league",
    region: "KR",
  },
  { id: "lpl", name: "League of Legends Pro League", code: "LPL", kind: "league", region: "CN" },
  { id: "worlds", name: "World Championship", code: "Worlds", kind: "international", region: null },
];
