import type { FeatureKey } from "./features";

export type NavIconKey =
  | "schedule"
  | "live"
  | "bp"
  | "champions"
  | "items"
  | "rift"
  | "patches"
  | "tier"
  | "teams"
  | "players"
  | "transfers"
  | "rankings"
  | "competitions"
  | "predictions";

export interface NavItem {
  href: string;
  label: string;
  /** 導覽列懸停時顯示的英文名稱（使用者 2026-11-05：導覽列的字改成英文）；中文 label 仍用於頁面標題等其他地方。 */
  en?: string;
  /** 圖示鍵；實際圖示由 UI 層對應（lib 不依賴 React）。 */
  icon: NavIconKey;
  /** 未指定代表永遠顯示。 */
  feature?: FeatureKey;
}

/** 頂部分頁（UI_DESIGN.md §2）。功能未開啟的項目不顯示。 */
export const NAV_ITEMS: readonly NavItem[] = [
  // 依用途分四組（使用者 2026-11-10，ADR-312）：看比賽 → 職業圈 → 遊戲資料 → 模型。
  // 看比賽：BP 在選角時和 LIVE 一起看，放在 LIVE 旁邊。
  { href: "/", label: "賽程", en: "Schedule", icon: "schedule" },
  { href: "/live", label: "即時", en: "Live", icon: "live", feature: "liveAnalysis" },
  { href: "/bp", label: "BP", en: "BP", icon: "bp", feature: "bpSimulator" },
  // 職業圈：由大到小，賽事 → 排行 → 隊伍 → 選手 → 轉會。
  {
    href: "/competitions",
    label: "賽事",
    en: "Events",
    icon: "competitions",
    feature: "competitionPages",
  },
  { href: "/rankings", label: "排行", en: "Rankings", icon: "rankings", feature: "teamPages" },
  { href: "/teams", label: "隊伍", en: "Teams", icon: "teams", feature: "teamPages" },
  { href: "/players", label: "選手", en: "Players", icon: "players", feature: "teamPages" },
  { href: "/transfers", label: "轉會", en: "Transfers", icon: "transfers", feature: "teamPages" },
  // 遊戲資料：Tier 是在評英雄，緊跟在英雄後面。
  { href: "/champions", label: "英雄", en: "Champions", icon: "champions", feature: "catalog" },
  { href: "/tier", label: "Tier", en: "Tier", icon: "tier", feature: "tierList" },
  { href: "/items", label: "裝備", en: "Items", icon: "items", feature: "catalog" },
  // 地圖內容：符文、召喚師技能、地圖物件（ADR-078）。
  { href: "/rift", label: "地圖", en: "Rift", icon: "rift", feature: "catalog" },
  { href: "/patches", label: "改版", en: "Patches", icon: "patches", feature: "catalog" },
  // 模型：回測與模型說明。
  {
    href: "/predictions",
    label: "預測",
    en: "Analysis",
    icon: "predictions",
    feature: "predictions",
  },
];

export function visibleNavItems(
  items: readonly NavItem[],
  isEnabled: (key: FeatureKey) => boolean,
): NavItem[] {
  return items.filter((item) => !item.feature || isEnabled(item.feature));
}

/** 判斷目前路徑是否屬於某個分頁（首頁只在完全相符時選中）。 */
export function isActiveNav(href: string, pathname: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
