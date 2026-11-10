import type { ReactNode } from "react";
import { ViewToggle, ViewToggleButton, ViewTogglePane } from "@/features/common/view-toggle";

/**
 * Team Stats 的檢視切換（使用者 2026-11-10，ADR-331／333）：左右鏡像比例條，或每隊一列的數字表。
 * 範圍文字本身是按鈕；切換與兩點指示在共用的 ViewToggle（ADR-334）。
 * 記住的值沿用 0＝鏡像、1＝數字表。
 */
export function TeamStatsViewSwitch({
  label,
  extra,
  left,
  right,
  mirror,
  table,
}: {
  /** 範圍文字（例如 2026 All Events），同時是切換按鈕。 */
  label: string;
  /** 文字右側的其他連結（完整比對）。 */
  extra?: ReactNode;
  /** 兩隊標頭（隊名、Logo）：鏡像檢視才顯示，表格裡每列已有隊名。 */
  left: ReactNode;
  right: ReactNode;
  mirror: ReactNode;
  table: ReactNode;
}) {
  const center = (
    <span className="flex items-center gap-2 text-xs text-muted">
      <ViewToggleButton label={label} names={["鏡像比例條", "數字表"]} className="h-7 px-1" />
      <span className="ml-1.5 flex items-center">{extra}</span>
    </span>
  );
  return (
    <ViewToggle storageKey="series-team-stats-view-v2">
      <ViewTogglePane index={0}>
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm">
          {left}
          {center}
          {right}
        </div>
        {mirror}
      </ViewTogglePane>
      <ViewTogglePane index={1}>
        <div className="mb-4 flex justify-center">{center}</div>
        {table}
      </ViewTogglePane>
    </ViewToggle>
  );
}
