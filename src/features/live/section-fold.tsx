"use client";

import { useState, useSyncExternalStore } from "react";
import { ChevronDown } from "@/features/common/icons";
import { nextFolded, parseFolded } from "@/lib/live/section-fold";

/** 這台瀏覽器收起來的分析區塊（使用者 2026-11-07）：換局、換比賽都維持。 */
const STORAGE_KEY = "lolas.live-fold.v1";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * 區塊收合狀態。預設展開；伺服器端一律當作展開，水合後才讀瀏覽器紀錄，所以收起來的區塊載入時可能閃一下。
 * 內容不卸載，只用 hidden 藏起來：走勢圖與區塊內的狀態不會重來。
 */
export function useSectionFold(id: string) {
  const raw = useSyncExternalStore(subscribe, read, () => "[]");
  const open = !parseFolded(raw).includes(id);
  // 只有使用者點開時才播動畫，載入頁面時不要每塊都彈一次。
  const [pop, setPop] = useState(false);
  const toggle = () => {
    setPop(!open);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextFolded(parseFolded(read()), id)));
    } catch {
      // 無法儲存時這次不生效。
    }
    listeners.forEach((l) => l());
  };
  return {
    open,
    toggle,
    /** 內容區的屬性：收起時隱藏，展開時播共用的彈出動畫（UI_DESIGN 原則 24）。 */
    bodyHidden: !open,
    bodyClass: pop ? "animate-[details-pop_420ms_cubic-bezier(0.2,0.9,0.3,1.2)_backwards]" : "",
  };
}

/** 可點的區塊標題：整列都能點，箭頭平常很淡，懸停才變亮，10 個區塊同時亮著會太雜。 */
export function FoldTitle({
  title,
  sub,
  open,
  onToggle,
}: {
  title: React.ReactNode;
  sub: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="group/fold section-label flex min-w-0 flex-1 cursor-pointer items-center gap-1 text-left transition-colors hover:text-foreground"
    >
      {title}
      <span className="section-sub">{sub}</span>
      <ChevronDown
        size={13}
        aria-hidden="true"
        className={`ml-1 shrink-0 opacity-30 transition-[opacity,rotate] duration-200 group-hover/fold:opacity-100 group-focus-visible/fold:opacity-100 ${open ? "" : "-rotate-90"}`}
      />
    </button>
  );
}
