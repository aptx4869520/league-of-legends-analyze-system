"use client";

import { useEffect, useState } from "react";

/** 捲過這個距離才顯示上方暗角：內容真的進到頂部列底下才需要，否則會蓋暗第一列。 */
const TOP_AT = 12;
/** 離底部小於這個距離就收掉下方暗角，最後一列才不會被蓋暗。 */
const BOTTOM_AT = 8;

/**
 * 整頁捲動的模糊暗角（排行頁，使用者 2026-11-06）：沒有收合標頭的頁面也能用，樣式與
 * CollapsingHero 的 edges 相同（.scroll-edge-top、.scroll-edge-bottom）。不攔截點擊。
 */
export function PageScrollEdges({ top = "3.5rem" }: { top?: string }) {
  const [edges, setEdges] = useState({ top: false, bottom: false });
  /**
   * 暗角起點（px）：畫面上有黏在頂部列下方的表頭（`thead.sticky` 或 `[data-sticky-head]`）時從它的下緣開始，
   * 沒有就貼頂部列（使用者 2026-11-28「上面壞掉」：沒有黏頂表頭的檢視，原本固定多留 2rem，中間露出一條沒模糊的內容）。
   */
  const [stuckBottom, setStuckBottom] = useState<number | null>(null);

  useEffect(() => {
    const measure = () => {
      const y = window.scrollY;
      const top = y > TOP_AT;
      const bottom = document.documentElement.scrollHeight - window.innerHeight - y > BOTTOM_AT;
      setEdges((e) => (e.top === top && e.bottom === bottom ? e : { top, bottom }));
      const bar = document.querySelector("header")?.getBoundingClientRect().bottom ?? 56;
      let stuck: number | null = null;
      for (const el of document.querySelectorAll<HTMLElement>(
        "main thead.sticky, main [data-sticky-head]",
      )) {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.top <= bar + 1 && r.bottom > bar + 1)
          stuck = Math.max(stuck ?? 0, r.bottom);
      }
      setStuckBottom((v) => (v === stuck ? v : stuck));
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener("scroll", measure, { passive: true });
    // 內容晚一點才載入或視窗改變時，頁面高度會變。
    const resize = new ResizeObserver(measure);
    resize.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", measure);
      resize.disconnect();
    };
  }, []);

  return (
    <>
      {/* 高度 0 的定位容器：貼齊頂部列（或頁面上固定的表頭）下緣，暗角從這裡往下。 */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 z-10 h-0"
        style={{ top: stuckBottom === null ? top : `${stuckBottom}px` }}
      >
        <span
          className={`scroll-edge-top block transition-opacity duration-300 ${edges.top ? "opacity-100" : "opacity-0"}`}
        />
      </div>
      <span
        aria-hidden="true"
        className={`scroll-edge-bottom ${edges.bottom ? "opacity-100" : "opacity-0"}`}
      />
    </>
  );
}
