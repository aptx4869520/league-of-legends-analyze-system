import Link from "next/link";
import type { ReactNode } from "react";

export interface PeriodTabItem {
  key: string;
  label: string;
  href: string;
  active: boolean;
}

/**
 * 期間選擇（全站共用，使用者 2026-11-08 排行頁首創、2026-11-12 推到單排 1D／3D／7D／14D）：
 * 平常只顯示日曆圖示＋目前的期間；滑過或鍵盤移入時，其他期間往橫向展開，選中的文字微光。
 * 不畫底色與邊框（UI_DESIGN 原則 13），選項少（≤5）且是短字的時間範圍才用；選項多改用 FilterMenu。
 */
export function PeriodTabs({
  label = "Period",
  icon,
  items,
  className = "",
}: {
  label?: string;
  icon: ReactNode;
  items: PeriodTabItem[];
  className?: string;
}) {
  return (
    <span
      role="group"
      aria-label={label}
      tabIndex={0}
      className={`group/period flex items-center rounded-full text-xs text-muted focus-visible:outline-none ${className}`}
    >
      {/* 圖示與目前期間靠近（使用者 2026-11-12：距離可以近一點）：-mr-0.5＋連結 px-2 ≈ 6px。 */}
      <span className="-mr-0.5 ml-2 inline-flex">{icon}</span>
      {items.map((d) => (
        <Link
          key={d.key}
          href={d.href}
          aria-current={d.active ? "page" : undefined}
          className={`inline-flex h-8 items-center overflow-hidden rounded-full whitespace-nowrap tabular-nums transition-all duration-200 ${
            d.active
              ? "glow-on px-2"
              : "max-w-0 px-0 opacity-0 group-focus-within/period:max-w-12 group-focus-within/period:px-2 group-focus-within/period:opacity-100 group-hover/period:max-w-12 group-hover/period:px-2 group-hover/period:opacity-100 hover:text-foreground"
          }`}
        >
          {d.label}
        </Link>
      ))}
    </span>
  );
}
