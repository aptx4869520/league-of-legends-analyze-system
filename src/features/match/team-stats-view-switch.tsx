"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type View = "mirror" | "table";
const VIEWS: readonly View[] = ["mirror", "table"];
const KEY = "series-team-stats-view";
/** 點擊後兩個小點停留多久才淡出。 */
const DOTS_MS = 1600;

/**
 * Team Stats 的檢視切換（使用者 2026-11-10，ADR-331／333）：左右鏡像比例條，或每隊一列的數字表。
 * 範圍文字本身就是按鈕，點一下換到另一種檢視；右側浮出上下兩個小點標示目前是第幾種
 * （上＝鏡像、下＝數字表），一段時間後淡出。不另放圖示按鈕。
 * 兩種內容都由伺服器先算好，這裡只切換顯示；選擇記在這台瀏覽器（localStorage）。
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
  const [view, setView] = useState<View>("mirror");
  const [dots, setDots] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => {
    // 伺服器先畫預設的鏡像，載入後再換成這台瀏覽器記住的檢視（延後一拍，避免在 effect 裡同步 setState）。
    const restore = window.setTimeout(() => {
      try {
        const saved = localStorage.getItem(KEY);
        if (saved === "table" || saved === "mirror") setView(saved);
      } catch {
        // 私密模式等讀不到時維持預設。
      }
    }, 0);
    return () => {
      window.clearTimeout(restore);
      window.clearTimeout(timer.current);
    };
  }, []);
  const toggle = () => {
    const next: View = view === "mirror" ? "table" : "mirror";
    setView(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // 寫不進去也不影響切換。
    }
    setDots(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDots(false), DOTS_MS);
  };
  const center = (
    <span className="flex items-center gap-2 text-xs text-muted">
      <button
        type="button"
        onClick={toggle}
        aria-label={`${label}：切換為${view === "mirror" ? "數字表" : "鏡像比例條"}`}
        className="hover-glow relative flex h-7 cursor-pointer items-center rounded-full px-1"
      >
        {label}
        {/* 上下兩個小點：亮的那個是目前的檢視；點擊後出現、停一下再淡出，不佔版面。 */}
        <span
          aria-hidden="true"
          className={`absolute top-1/2 -right-2 flex -translate-y-1/2 flex-col gap-1 transition-opacity duration-500 ${dots ? "opacity-100" : "opacity-0"}`}
        >
          {VIEWS.map((v) => (
            <span
              key={v}
              className={`size-1 rounded-full transition-colors duration-300 ${v === view ? "bg-foreground" : "bg-foreground/25"}`}
            />
          ))}
        </span>
      </button>
      <span className="ml-1.5 flex items-center">{extra}</span>
    </span>
  );
  return (
    <div>
      {view === "mirror" ? (
        <>
          <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 text-sm">
            {left}
            {center}
            {right}
          </div>
          {mirror}
        </>
      ) : (
        <>
          <div className="mb-4 flex justify-center">{center}</div>
          {table}
        </>
      )}
    </div>
  );
}
