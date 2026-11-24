/**
 * 隊伍雷達的分類（ADR-349／368）：keys 為 null 時用隊伍雷達原本全部的軸（綜合），
 * 其餘從同一份百分位挑軸，依列出的順序繞一圈。隊伍比對頁與隊伍頁共用。
 */
export const TEAM_RADAR_GROUPS: ReadonlyArray<{
  title: string;
  sub: string;
  keys: readonly string[] | null;
}> = [
  { title: "Overall", sub: "綜合", keys: null },
  {
    title: "Objectives",
    sub: "資源",
    keys: ["firstTower", "grubs", "firstDragon", "herald", "firstBaron"],
  },
  { title: "Economy", sub: "經濟與團戰", keys: ["gpm", "dpm", "kd", "vspm"] },
];

/** 依分類挑軸；keys 為 null 時回傳全部。 */
export function pickAxes<T extends { key: string }>(
  axes: readonly T[],
  keys: readonly string[] | null,
): T[] {
  return keys === null ? [...axes] : keys.flatMap((k) => axes.filter((x) => x.key === k));
}
