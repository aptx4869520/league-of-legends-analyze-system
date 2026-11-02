/**
 * 資料模式（ADR-001）。所有比賽狀態都必須帶此標示，UI 不得隱藏。
 */
export const DATA_MODES = ["live", "delayed", "manual", "simulated", "historical"] as const;

export type DataMode = (typeof DATA_MODES)[number];

export const DATA_MODE_LABELS: Record<DataMode, string> = {
  live: "即時",
  delayed: "延遲",
  manual: "手動",
  simulated: "模擬",
  historical: "賽後",
};

export function isDataMode(value: unknown): value is DataMode {
  return typeof value === "string" && (DATA_MODES as readonly string[]).includes(value);
}
