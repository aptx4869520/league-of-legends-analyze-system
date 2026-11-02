import type { FeatureKey } from "./features";

export interface NavItem {
  href: string;
  label: string;
  /** 未指定代表永遠顯示。 */
  feature?: FeatureKey;
}

/** 頂部分頁（UI_DESIGN.md §2）。功能未開啟的項目不顯示。 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/", label: "賽程" },
  { href: "/draft", label: "BP 看板", feature: "draftBoard" },
  { href: "/champions", label: "英雄", feature: "catalog" },
  { href: "/items", label: "裝備", feature: "catalog" },
  { href: "/tier", label: "Tier", feature: "tierList" },
  { href: "/teams", label: "隊伍", feature: "teamPages" },
  { href: "/competitions", label: "賽事", feature: "competitionPages" },
  { href: "/predictions", label: "預測", feature: "predictions" },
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
