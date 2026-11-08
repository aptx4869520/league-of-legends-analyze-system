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
}

/**
 * 展開收合式篩選選單：平常只顯示「圖示＋目前的值」，點開才列出全部選項（使用者 2026-11-04 要求篩選列精簡）。
 * 點選項後換頁；點外面或按 Esc 收起。按鈕不畫邊框（UI_DESIGN 原則 13）。
 */
export function FilterMenu({
  label,
  icon,
  items,
  align = "left",
  plain = false,
}: {
  /** 選單名稱（懸停說明與無障礙標籤），例如「年份」。 */
  label: string;
  icon: ReactNode;
  items: FilterMenuItem[];
  /** 清單對齊按鈕的左緣或右緣；放在頁面右側時用 right，避免清單超出畫面。 */
  align?: "left" | "right";
  /** 不畫底色（放在無底色的篩選列裡，使用者 2026-11-05）。 */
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
      <Tip label={label} mode="float">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}：${current?.label ?? ""}`}
          onClick={() => setOpen((v) => !v)}
          className={`inline-flex h-8 items-center gap-1.5 rounded-full ${plain ? "px-2" : "px-2"} text-xs tabular-nums hover:text-foreground focus-visible:text-foreground focus-visible:outline-none ${open ? "text-foreground" : "text-muted"}`}
        >
          {icon}
          <span>{current?.label}</span>
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={`transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </Tip>
      {open && (
        <ScrollArea
          as="ul"
          ref={listRef}
          role="listbox"
          aria-label={label}
          className={`absolute top-full z-40 mt-1 max-h-72 min-w-full rounded-lg bg-surface-raised p-1 shadow-xl shadow-black/40 ring-1 ring-border ${align === "right" ? "right-0 origin-top-right" : "left-0 origin-top-left"}`}
        >
          {items.map((i) => (
            <li key={i.key} role="option" aria-selected={i.active}>
              <Link
                href={i.href}
                onClick={() => setOpen(false)}
                className={`block rounded-md px-3 py-1.5 text-xs whitespace-nowrap tabular-nums ${i.active ? "glow-on" : "text-muted hover-glow hover:text-foreground"}`}
              >
                {i.label}
              </Link>
            </li>
          ))}
        </ScrollArea>
      )}
    </div>
  );
}
