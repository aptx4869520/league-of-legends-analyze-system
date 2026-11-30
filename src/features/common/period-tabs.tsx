"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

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
 * 點了之後立刻收回去（使用者 2026-11-25：滑鼠還停在上面、連結又保有焦點，原本會一直展開），
 * 滑鼠離開後才恢復懸停展開；鍵盤只在 :focus-visible 時展開（UI 第 34 條，不用 focus-within）。
 */
const hushAfterClick = { current: false };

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
  // 換頁後元件會重新建立，剛點過的「收起」記在模組變數裡帶過去（滑鼠離開後才清掉）。
  const [hush, setHush] = useState(() => hushAfterClick.current);
  return (
    <span
      onMouseLeave={() => {
        hushAfterClick.current = false;
        setHush(false);
      }}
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
          onClick={(e) => {
            hushAfterClick.current = true;
            setHush(true);
            e.currentTarget.blur();
          }}
          className={`inline-flex h-8 items-center overflow-hidden rounded-full whitespace-nowrap tabular-nums transition-all duration-200 ${
            d.active
              ? "glow-on px-2"
              : hush
                ? "max-w-0 px-0 opacity-0"
                : "max-w-0 px-0 opacity-0 group-has-[:focus-visible]/period:max-w-12 group-has-[:focus-visible]/period:px-2 group-has-[:focus-visible]/period:opacity-100 group-focus-visible/period:max-w-12 group-focus-visible/period:px-2 group-focus-visible/period:opacity-100 group-hover/period:max-w-12 group-hover/period:px-2 group-hover/period:opacity-100 hover:text-foreground"
          }`}
        >
          {d.label}
        </Link>
      ))}
    </span>
  );
}
