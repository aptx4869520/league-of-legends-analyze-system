import type { ReactNode } from "react";
import { FilterMenu } from "@/features/common/filter-menu";
import { Layers, Tag } from "@/features/common/icons";
import { RoleIcon } from "@/features/common/viz";
import {
  moreFilterCount,
  PRO_ROLE_LABELS,
  PRO_ROLES,
  proFilterParams,
  type ProFilters,
} from "@/lib/stats/pro-filters";
import { ProMoreFilters, type ProFilterOption } from "./pro-more-filters";

/**
 * Pro Stats／Matchups 的篩選列：常用的階段、版本、路線各一個選單，其他收進圖示展開的面板。
 * `base` 是不屬於這裡的網址參數（檢視、賽事、賽季）。
 */
export function ProFiltersBar({
  basePath,
  base,
  filters,
  year,
  stages,
  patches,
  champions,
  players,
  hideRole = false,
}: {
  basePath: string;
  base: Record<string, string>;
  filters: ProFilters;
  /** 年份選單：很少切換，放在常用條件後面（使用者 2026-11-07）。 */
  year: ReactNode;
  stages: readonly string[];
  patches: readonly string[];
  champions: readonly ProFilterOption[];
  players: readonly ProFilterOption[];
  /** 隊伍表不分路線。 */
  hideRole?: boolean;
}) {
  const current = proFilterParams(filters);
  const href = (key: string, value: string | null) => {
    const merged: Record<string, string> = { ...base, ...current };
    if (value) merged[key] = value;
    else delete merged[key];
    const q = new URLSearchParams(merged).toString();
    return q ? `${basePath}?${q}` : basePath;
  };
  const menu = (
    key: "stage" | "patch" | "role",
    all: string,
    options: readonly (readonly [string, string])[],
  ) => [
    { key: "all", label: all, href: href(key, null), active: filters[key] === null },
    ...options.map(([value, label]) => ({
      key: value,
      label,
      href: href(key, value),
      active: filters[key] === value,
    })),
  ];
  // 面板要保留的條件：只留選單那三個，其他由面板自己帶。
  const outer: Record<string, string> = { ...base };
  for (const key of ["stage", "patch", "role"] as const) {
    if (current[key]) outer[key] = current[key];
  }
  return (
    <>
      <FilterMenu
        plain
        label="Stage"
        icon={<Layers size={14} aria-hidden="true" />}
        items={menu(
          "stage",
          "All Stages",
          stages.map((s) => [s, s] as const),
        )}
      />
      <FilterMenu
        plain
        label="Patch"
        icon={<Tag size={14} aria-hidden="true" />}
        items={menu(
          "patch",
          "All Patches",
          patches.map((p) => [p, p] as const),
        )}
      />
      {!hideRole && (
        <FilterMenu
          plain
          label="Role"
          icon={<RoleIcon role="all" size={16} />}
          items={menu(
            "role",
            "All Roles",
            PRO_ROLES.map((r) => [r, PRO_ROLE_LABELS[r]] as const),
          )}
        />
      )}
      {year}
      <ProMoreFilters
        basePath={basePath}
        params={outer}
        values={{
          from: filters.from ?? "",
          to: filters.to ?? "",
          min: filters.min ? String(filters.min) : "",
          champ: filters.champion ?? "",
          player: filters.player ?? "",
        }}
        active={moreFilterCount(filters)}
        champions={champions}
        players={players}
      />
    </>
  );
}
