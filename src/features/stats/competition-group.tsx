"use client";

import { useState, type ReactNode } from "react";
import { ExpandPanel } from "@/features/common/expand-panel";
import { ChevronRight } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/**
 * 賽事選單：平常只有圖示，選中的賽事帶名稱留在外面，點圖示往右展開其他賽事，所以箭頭用「>」。
 * 不會因為點別處收起來，要再點一次圖示（使用者 2026-11-07）。展開時圖示亮起、箭頭轉向。
 */
export function CompetitionGroup({
  label,
  icon,
  selected,
  others,
}: {
  label: string;
  icon: ReactNode;
  /** 目前選中的賽事；一直顯示。 */
  selected: ReactNode;
  /** 其他賽事；展開才顯示。 */
  others: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center gap-1">
      <Tip label={label}>
        <button
          type="button"
          aria-expanded={open}
          aria-label={label}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex h-8 items-center gap-1 rounded-full px-2 transition-colors duration-300 ${
            open ? "glow-on" : "text-muted hover:text-foreground"
          }`}
        >
          {icon}
          <ChevronRight
            size={12}
            aria-hidden="true"
            className={`transition-transform duration-300 ${open ? "rotate-180" : ""}`}
          />
        </button>
      </Tip>
      {selected}
      <ExpandPanel open={open} axis="x">
        <ul className="flex items-center gap-1 whitespace-nowrap" aria-label={label}>
          {others}
        </ul>
      </ExpandPanel>
    </li>
  );
}
