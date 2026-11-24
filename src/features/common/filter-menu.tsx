"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "./icons";
import { popIn } from "./pop-motion";
import { ScrollArea } from "./scroll-area";
import { Tip } from "./tip";

export interface FilterMenuItem {
  key: string;
  label: string;
  href: string;
  active: boolean;
  /** 選項圖示（賽區 Logo、路線圖示等）；按鈕顯示目前選中項目的圖示，沒有就用選單的 icon。 */
  icon?: ReactNode;
}

/**
 * 展開收合式篩選選單：平常只顯示「圖示＋下箭頭」，點開時目前的值橫向展開、同時列出全部選項
 * （使用者 2026-11-04 要求篩選列精簡；2026-11-08 改成平常不顯示文字）。目前的值懸停可看。
 * 點選項後換頁；點外面或按 Esc 收起。按鈕不畫邊框（UI_DESIGN 原則 13）。
 */
export function FilterMenu({
  label,
  icon,
  items,
  align = "left",
  native = false,
}: {
  /** 選單名稱（懸停說明與無障礙標籤），例如「年份」。 */
  label: string;
  icon: ReactNode;
  items: FilterMenuItem[];
  /** 清單對齊按鈕的左緣或右緣；放在頁面右側時用 right，避免清單超出畫面。 */
  align?: "left" | "right";
  /** 用一般 <a> 整頁換頁（純靜態網站沒有 Next 的 RSC 回應，例如公開轉會頁 ADR-485）。 */
  native?: boolean;
  /** 舊參數：按鈕已一律不畫底色（2026-11-08 改成只顯示圖示），保留型別讓既有呼叫不必改。 */
  plain?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLElement>(null);

  // 彈出效果（UI_DESIGN 原則 24，與全站收合元件共用 popIn）。
  useEffect(() => {
    if (open && listRef.current) popIn(listRef.current);
  }, [open]);
  const current = items.find((i) => i.active) ?? items[0];
  // 選了第一項（預設）以外的值時按鈕維持亮色：文字收起來後，靠亮度看出有篩選。
  const filtered = current !== items[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (items.length <= 1) return null;
  return (
    <div ref={ref} className="relative">
      {/* 收合時文字藏起來，懸停說明帶目前的值。 */}
      <Tip label={`${label}: ${current?.label ?? ""}`} mode="float">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}：${current?.label ?? ""}`}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex h-8 items-center rounded-full px-2 text-xs tabular-nums hover:text-foreground focus-visible:text-foreground focus-visible:outline-none ${open || filtered ? "text-foreground" : "text-muted"}`}
        >
          {/* 收合時按鈕上的圖示一律跟著文字顏色（灰、懸停變亮），路線圖示的暗黃也一樣（使用者 2026-11-08）。 */}
          <span className="menu-icon-mono inline-flex">{current?.icon ?? icon}</span>
          {/* 平常只有圖示＋下箭頭，點開時文字橫向展開（使用者 2026-11-08，全站）。 */}
          <span
            aria-hidden="true"
            className={`overflow-hidden whitespace-nowrap transition-[max-width,opacity,margin] duration-300 ease-out ${open ? "ml-1.5 max-w-48 opacity-100" : "ml-0 max-w-0 opacity-0"}`}
          >
            {current?.label}
          </span>
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={`ml-1 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </Tip>
      {open && (
        <ScrollArea
          as="ul"
          ref={listRef}
          role="listbox"
          aria-label={label}
          // scroll-py-1：清單有 p-1 內距，項目又貼齊頂端（snap-start），不加的話瀏覽器會捲下 4px 去貼齊第一項，
          // ScrollArea 以為上方還有內容，第一項被套上漸隱與模糊（使用者 2026-11-23：展開後第一個會模糊掉）。
          className={`absolute top-full z-40 mt-1 max-h-72 min-w-full scroll-py-1 rounded-lg bg-surface-raised p-1 shadow-xl shadow-black/40 ring-1 ring-border ${align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"}`}
        >
          {items.map((i) => (
            <li key={i.key} role="option" aria-selected={i.active}>
              {native ? (
                <a
                  href={i.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs whitespace-nowrap tabular-nums ${i.active ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
                >
                  {i.icon}
                  {i.label}
                </a>
              ) : (
                <Link
                  href={i.href}
                  onClick={() => setOpen(false)}
                  className={`flex items-center gap-2 rounded-md px-3 py-1.5 text-xs whitespace-nowrap tabular-nums ${i.active ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
                >
                  {i.icon}
                  {i.label}
                </Link>
              )}
            </li>
          ))}
        </ScrollArea>
      )}
    </div>
  );
}
